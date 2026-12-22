// Registry of known providers (shared APIs and services) and every name they have been called,
// built from cases, answers and questions. Pure, so it is unit-tested. Used to widen a scan to every
// known name, and (build step 3/4) to spot a provider mentioned on an ordinary issue or page.

const key = (s) => String(s || '').trim().toLowerCase();

// Plain-language reasons for an earlier answer not being reused (rules.js applicability reasons).
export const REASON_TEXT = {
  superseded: 'a newer answer from the same team replaced it',
  expired: 'it has expired',
  version_out_of_scope: 'it was about other versions',
  environment_out_of_scope: 'it was about other environments',
  coarse_answer: "it didn't say which fields they use, so it can't tell whether these fields matter",
  interface_not_touched: 'it was about other fields',
  unsure: 'they answered "not sure"',
  different_provider: 'it was about another API',
};
export const reasonText = (r) => REASON_TEXT[r] || String(r || '').replace(/_/g, ' ');

// → Map(providerKey → { provider, names: [provider, ...aliases], cases: [issueKey], consumers: [name] })
export function buildRegistry(cases = [], assertions = [], questions = []) {
  const reg = new Map();
  const entry = (provider) => {
    const k = key(provider);
    if (!k) return null;
    if (!reg.has(k)) reg.set(k, { provider: String(provider).trim(), names: new Map(), cases: new Set(), consumers: new Map() });
    return reg.get(k);
  };
  const addName = (e, n) => { const k = key(n); if (k && !e.names.has(k)) e.names.set(k, String(n).trim()); };
  const addConsumer = (e, c) => { const k = key(c); if (k && !e.consumers.has(k)) e.consumers.set(k, String(c).trim()); };

  for (const c of cases) {
    const e = entry(c?.provider);
    if (!e) continue;
    addName(e, c.provider);
    for (const a of c.aliases || []) addName(e, a);
    if (c.issueKey) e.cases.add(c.issueKey);
  }
  for (const a of assertions) {
    const e = entry(a?.provider);
    if (!e) continue;
    addName(e, a.provider);
    if (!a.supersededBy) addConsumer(e, a.consumer);
  }
  for (const q of questions) {
    const e = entry(q?.provider);
    if (!e) continue;
    addName(e, q.provider);
    addConsumer(e, q.consumer);
  }

  const out = new Map();
  for (const [k, e] of reg) {
    out.set(k, { provider: e.provider, names: [...e.names.values()], cases: [...e.cases].sort(), consumers: [...e.consumers.values()].sort((x, y) => x.localeCompare(y)) });
  }
  return out;
}

// Every known name for a provider, the given ones first, without duplicates (case-insensitive).
export function knownNames(registry, provider, extra = []) {
  const seen = new Map();
  for (const n of [provider, ...extra, ...(registry.get(key(provider))?.names || [])]) {
    const k = key(n);
    if (k && !seen.has(k)) seen.set(k, String(n).trim());
  }
  return [...seen.values()];
}
