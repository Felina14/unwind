// The memory ledger, stored in Forge KVS. Authoritative for Unwind's decisions.
import { kvs, WhereConditions } from '@forge/kvs';

const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

async function all(prefix) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    out.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

// ---- cases ----
export const getCase = (issueKey) => kvs.get(`case:${issueKey}`);
export const listCases = () => all('case:');
export const saveCase = (issueKey, c) => kvs.set(`case:${issueKey}`, { ...c, issueKey, updatedAt: new Date().toISOString() });

// Scans are per user. A scan runs as the user, so its evidence and coverage are what that person can
// read: storing one shared scan let the last scanner overwrite everyone's view, and showed evidence to
// people without access to its source. Questions and answers stay shared, and
// decide() keeps any consumer that has one, so the case's outcome doesn't depend on who scanned.
const scanKey = (issueKey, accountId) => `scan:${issueKey}:${accountId}`;
export const getScan = (issueKey, accountId) => (accountId ? kvs.get(scanKey(issueKey, accountId)) : undefined);
export const saveScan = (issueKey, accountId, s) => kvs.set(scanKey(issueKey, accountId), s);

// "Not relevant" is a decision about a consumer of a provider (e.g. a typo fix in docs), not about one
// person's scan or one case: stored per provider, so it holds for the next change too, and can be undone.
// It only hides evidence-only candidates: decide() still lists any consumer with an answer or an open question.
// Also reads the older per-case list (dismiss:{issueKey}) so earlier dismissals keep working.
const provDismissKey = (provider) => `dismiss:p:${String(provider).toLowerCase()}`;
const caseDismissKey = (issueKey) => `dismiss:${issueKey}`;

// → [{ key, consumer, caseKey, at }] (key = lower-cased consumer)
export async function getDismissed(issueKey, provider) {
  const [prov, legacy] = await Promise.all([provider ? kvs.get(provDismissKey(provider)) : null, getLegacyCaseList(issueKey)]);
  const out = new Map();
  for (const d of prov || []) out.set(d.key, d);
  const moved = legacy.filter((k) => !out.has(k)).map((k) => ({ key: k, consumer: k, caseKey: issueKey, at: new Date().toISOString() }));
  for (const d of moved) out.set(d.key, d);
  // One-time move of older per-case dismissals into the provider's list, so they hold for the next change too.
  if (provider && moved.length) await kvs.set(provDismissKey(provider), [...(prov || []), ...moved]);
  return [...out.values()];
}

export async function dismiss(issueKey, provider, consumer, by) {
  const k = String(consumer).toLowerCase();
  const list = (await kvs.get(provDismissKey(provider))) || [];
  if (!list.some((d) => d.key === k)) list.push({ key: k, consumer: String(consumer), caseKey: issueKey, by, at: new Date().toISOString() });
  await kvs.set(provDismissKey(provider), list);
}

export async function restore(issueKey, provider, consumer) {
  const k = String(consumer).toLowerCase();
  const list = (await kvs.get(provDismissKey(provider))) || [];
  await kvs.set(provDismissKey(provider), list.filter((d) => d.key !== k));
  const legacy = await getLegacyCaseList(issueKey);
  await kvs.set(caseDismissKey(issueKey), legacy.filter((x) => x !== k)); // also stops the old-scan fallback
}

async function getLegacyCaseList(issueKey) {
  const l = await kvs.get(caseDismissKey(issueKey));
  if (l) return l;
  const oldScan = await kvs.get(`scan:${issueKey}`);
  return (oldScan?.candidates || []).filter((x) => x.dismissed).map((x) => x.consumer.toLowerCase());
}

// ---- assertions (the memory) ----
export const listAssertions = () => all('assert:');

export async function addAssertion(a) {
  const rec = { ...a, id: id(), confirmedAt: new Date().toISOString() };
  // A newer answer from the same consumer about the same provider and scope supersedes older ones. A changed
  // answer (rec.replaces) always supersedes the one it corrects, whatever its scope; the old one stays as history.
  const existing = await listAssertions();
  for (const old of existing) {
    if (!old.supersededBy && rec.replaces && old.id === rec.replaces) {
      await kvs.set(`assert:${old.id}`, { ...old, supersededBy: rec.id });
    } else if (!old.supersededBy && old.provider.toLowerCase() === rec.provider.toLowerCase()
        && old.consumer.toLowerCase() === rec.consumer.toLowerCase()
        && JSON.stringify(old.scope?.versions || []) === JSON.stringify(rec.scope?.versions || [])) {
      await kvs.set(`assert:${old.id}`, { ...old, supersededBy: rec.id });
    }
  }
  await kvs.set(`assert:${rec.id}`, rec);
  return rec;
}

// ---- questions ----
export const getQuestion = (questionKey) => kvs.get(`q:${questionKey}`);
export const saveQuestion = (questionKey, q) => kvs.set(`q:${questionKey}`, q);
export const listQuestions = () => all('q:');

export async function pendingFor(caseKey) {
  const qs = await listQuestions();
  return qs.filter((q) => q.caseKey === caseKey && !q.answeredAt);
}

// ---- question claims ----
// Two "Ask" clicks can reach the server at once, and both see "no pending question". An atomic
// FAIL_IF_EXISTS set lets exactly one invocation create the question for a consumer.
// The claim expires after 10 minutes; by then the saved q: record marks the consumer as awaiting.
const claimKey = (caseKey, consumer) => `claim:${caseKey}:${String(consumer).toLowerCase()}`;

export async function claimQuestion(caseKey, consumer) {
  const key = claimKey(caseKey, consumer);
  try {
    await kvs.set(key, { at: new Date().toISOString() }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 10, unit: 'MINUTES' } });
    return true;
  } catch (e) {
    if (await kvs.get(key)) return false; // someone else holds it
    throw e;
  }
}

export const releaseQuestion = (caseKey, consumer) => kvs.delete(claimKey(caseKey, consumer));

// ---- self-registration suggestions (selfreg.js) ----
// One per issue and provider: { provider, consumer, snippet, author, commentId, issueKey, createdAt,
// status: 'open' | 'registered' | 'dismissed' }. A dismissed or registered one is never reopened.
const suggestKey = (issueKey, providerKey) => `suggest:${issueKey}:${providerKey}`;
export const getSuggestion = (issueKey, providerKey) => kvs.get(suggestKey(issueKey, providerKey));
export const saveSuggestion = (issueKey, providerKey, s) => kvs.set(suggestKey(issueKey, providerKey), s);
export const suggestionsFor = (issueKey) => all(`suggest:${issueKey}:`);
