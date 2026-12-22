// The reply for the assess-change tool (Rovo agent and external MCP clients such as Claude Code or Cursor).
// Pure: decisions come from rules.js unchanged; this only words them, adds issue keys and links, and refuses to
// let "nothing on record" read as "nobody depends on it".

import { decide, openQuestionsFor } from './rules.js';
import { buildRegistry, reasonText } from './registry.js';
import { usesOnlyText } from './text.js';

export const NO_RECORD_TEXT = 'No scan on record for this API. Unknown ≠ unused. Open the change in Jira and run Who depends on this?';
const NOTE = 'From owner answers and open questions in Unwind. "blocks" and "cleared" come from an owner\'s answer; "awaiting" means asked and not answered yet (unknown); "ask" means no usable answer (unknown). Teams nobody has found or asked about are not listed. This is never a safe-to-change verdict: the most it can say is eligible for owner approval.';

const norm = (s) => String(s || '').trim().toLowerCase();
const splitList = (s) => (Array.isArray(s) ? s : String(s || '').split(',')).map((x) => x.trim()).filter(Boolean);
const list = (xs) => (xs && xs.length && !(xs.length === 1 && xs[0] === '*') ? xs.join(', ') : null);

// The provider's canonical name if the input is its name or a known alias; null if Unwind has nothing on it.
export function resolveProvider(input, { cases = [], assertions = [], questions = [] } = {}) {
  const k = norm(input);
  if (!k) return null;
  for (const e of buildRegistry(cases, assertions, questions).values()) {
    if (norm(e.provider) === k || [...e.names.keys(), ...e.names.values()].some((n) => norm(n) === k)) return e.provider;
  }
  return null;
}

function scopeText(a) {
  const s = a?.scope || {};
  const parts = [list(s.versions) && `versions ${list(s.versions)}`, list(s.environments) && `environments ${list(s.environments)}`, list(s.interfaces) && `fields ${list(s.interfaces)}`].filter(Boolean);
  return parts.length ? ` (${parts.join('; ')})` : '';
}

function reasonFor(row, a) {
  if (row.outcome === 'blocks') return `Owner answered "we depend on it"${scopeText(a)}.`;
  if (row.outcome === 'cleared') {
    if (row.basis?.note === 'depends on other interfaces only') return `Owner answered "we depend on it", but ${usesOnlyText(a?.scope?.interfaces)}, so this change doesn't touch what they use.`;
    return `Owner answered "we don't depend on it"${scopeText(a)}.`;
  }
  if (row.outcome === 'awaiting') return `Asked${row.asked?.questionKey ? ` on ${row.asked.questionKey}` : ''}, not answered yet. Unknown until the owner answers.`;
  const why = (row.skipped || []).map((s) => reasonText(s.reason));
  return why.length ? `No usable answer: ${[...new Set(why)].join('; ')}. Unknown: ask the owner.` : 'No answer on record. Unknown: ask the owner.';
}

/**
 * input: { provider, version?, environment?, interfaces? (comma-separated or array) }
 * data:  { cases, assertions, questions } from the ledger. site: the Jira base URL, for links ('' for none).
 */
export function assessReply(input, data, site = '') {
  const { cases = [], assertions = [], questions = [] } = data || {};
  const asked = String(input?.provider || '').trim();
  const provider = resolveProvider(asked, data);
  if (!provider) {
    return { status: 'no_record', provider: asked, message: NO_RECORD_TEXT, consumers: [], note: NOTE };
  }
  const interfaces = splitList(input.interfaces);
  const change = {
    provider, kind: interfaces.length ? 'breaking' : 'retire',
    version: String(input.version || '').trim() || null, environment: String(input.environment || '').trim() || null, interfaces,
  };
  const pending = openQuestionsFor(change, null, questions);
  const r = decide(change, [], assertions, pending);
  const byId = new Map(assertions.map((a) => [a.id, a]));
  const link = (k) => (k && site ? `${site.replace(/\/$/, '')}/browse/${k}` : null);
  const consumers = r.rows.map((row) => {
    const a = row.basis ? byId.get(row.basis.assertionId) : null;
    // For "ask", point at the newest answer that couldn't be reused, so the agent can show where it was given.
    const prior = a || (row.skipped || []).map((x) => byId.get(x.id)).find(Boolean) || null;
    const questionKey = row.asked?.questionKey || prior?.questionKey || null;
    const caseKey = row.asked?.caseKey || prior?.caseKey || null;
    const sourceKey = prior?.sourceKey || null;
    const issueKeys = [...new Set([questionKey, sourceKey, caseKey].filter(Boolean))];
    return {
      consumer: row.consumer, outcome: row.outcome, reason: reasonFor(row, a),
      confirmedAt: row.basis?.confirmedAt || null, questionKey, caseKey, issueKeys,
      links: issueKeys.map(link).filter(Boolean),
    };
  });
  const changeKeys = [...new Set(cases.filter((c) => norm(c.provider) === norm(provider)).map((c) => c.issueKey).filter(Boolean))];
  const out = { status: r.status, provider, change, consumers, summary: r.summary, changeIssues: changeKeys, note: NOTE };
  if (!consumers.length) out.message = `Unwind has ${provider} on record, but no team has been found or asked for this scope. Unknown ≠ unused. Open the change in Jira and run Who depends on this?`;
  return out;
}
