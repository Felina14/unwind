// Cross-product mirror. Forge storage is per installation, so the Confluence installation can't read the
// ledger kept by the Jira installation. The Jira side copies a small, public summary
// onto Unwind's own issues as an issue property; the Confluence side reads it back through Jira, as the
// viewer, so nobody sees entries from issues they can't open. The KVS ledger stays authoritative; this is a
// read-only copy with no account ids, holding the same facts already published to Rovo for the whole site.
// Pure, so it is unit-tested.

export const PROP_KEY = 'unwind';
export const MIRROR_JQL = 'labels in (unwind-change, unwind-question, unwind-registered) ORDER BY created ASC';

export function caseProp(c) {
  return { v: 1, type: 'case', provider: c.provider, aliases: c.aliases || [] };
}

// The question and, if answered, its answer (the assertion it created), including whether a later answer
// from the same team superseded it.
export function questionProp(q, assertion) {
  const a = assertion
    ? { status: a2s(assertion.status), scope: assertion.scope || {}, confirmedAt: assertion.confirmedAt, supersededBy: assertion.supersededBy || null, note: String(assertion.note || '').slice(0, 200) }
    : null;
  return { v: 1, type: 'question', provider: q.provider, consumer: q.consumer, caseKey: q.caseKey, version: q.version || null, due: q.due || null, answeredAt: q.answeredAt || null, answer: a };
}
// An ordinary issue where people registered their team from a comment (selfreg.js): every such answer on it.
export function registrationsProp(assertions) {
  return { v: 1, type: 'registrations', items: assertions.map((a) => ({ provider: a.provider, consumer: a.consumer, status: a2s(a.status), scope: a.scope || {}, confirmedAt: a.confirmedAt, supersededBy: a.supersededBy || null, note: String(a.note || '').slice(0, 200) })) };
}
const a2s = (s) => (['dependent', 'not_dependent', 'unsure'].includes(s) ? s : 'unsure');

// Search results (with properties) → the same shapes the ledger returns, for registry and summaries.
export function fromIssues(issues = []) {
  const cases = [];
  const assertions = [];
  const questions = [];
  for (const issue of issues) {
    const p = issue?.properties?.[PROP_KEY];
    if (p?.v === 1 && p.type === 'registrations' && Array.isArray(p.items)) {
      for (const r of p.items) {
        if (r?.provider && r.consumer) assertions.push({ provider: r.provider, consumer: r.consumer, sourceKey: issue.key, status: r.status, scope: r.scope || {}, confirmedAt: r.confirmedAt, supersededBy: r.supersededBy || undefined, note: r.note });
      }
      continue;
    }
    if (!p || p.v !== 1 || !p.provider) continue;
    if (p.type === 'case') cases.push({ issueKey: issue.key, provider: p.provider, aliases: Array.isArray(p.aliases) ? p.aliases : [] });
    if (p.type === 'question') {
      questions.push({ questionKey: issue.key, caseKey: p.caseKey, provider: p.provider, consumer: p.consumer, version: p.version, due: p.due, answeredAt: p.answeredAt });
      if (p.answer) {
        assertions.push({ provider: p.provider, consumer: p.consumer, questionKey: issue.key, caseKey: p.caseKey, status: p.answer.status, scope: p.answer.scope || {}, confirmedAt: p.answer.confirmedAt, supersededBy: p.answer.supersededBy || undefined, note: p.answer.note });
      }
    }
  }
  return { cases, assertions, questions };
}
