// Everyday-use status (jira:issueContext): which known providers an issue mentions, and what Unwind's
// memory says about each. Pure and cheap: a string match against the registry, no model call on view.
import { decide } from './rules.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => String(s || '').trim().toLowerCase();

// Whole-name matches only: "CustomerSync" matches "customersync" and "CustomerSync's" but not "CustomerSyncer".
export function countMentions(text, name) {
  const n = String(name || '').trim();
  if (n.length < 3) return 0; // too short to be a reliable name
  const re = new RegExp(`(^|[^a-z0-9])${esc(n.toLowerCase())}(?=$|[^a-z0-9])`, 'g');
  return (String(text || '').toLowerCase().match(re) || []).length;
}

// → [{ provider, count }] for every registry provider mentioned under any of its names, most mentioned first.
export function findProviders(registry, text) {
  const out = [];
  for (const e of registry.values()) {
    const count = e.names.reduce((n, name) => n + countMentions(text, name), 0);
    if (count) out.push({ provider: e.provider, count });
  }
  return out.sort((a, b) => b.count - a.count || a.provider.localeCompare(b.provider));
}

// What the memory says about one provider: current answers by status, and teams asked but not answered.
export function providerSummary(provider, assertions = [], questions = []) {
  const p = norm(provider);
  const current = assertions.filter((a) => norm(a.provider) === p && !a.supersededBy)
    .sort((x, y) => String(y.confirmedAt).localeCompare(String(x.confirmedAt)));
  const pick = (status) => current.filter((a) => a.status === status)
    .map((a) => ({ consumer: a.consumer, scope: a.scope || {}, confirmedAt: a.confirmedAt, questionKey: a.questionKey || a.sourceKey }));
  const open = questions.filter((q) => norm(q.provider) === p && !q.answeredAt)
    .map((q) => ({ consumer: q.consumer, questionKey: q.questionKey, caseKey: q.caseKey, version: q.version, due: q.due }));
  return { provider, depend: pick('dependent'), notDependent: pick('not_dependent'), unsure: pick('unsure'), unanswered: open };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Lozenge for an ordinary issue that mentions a provider. Never green: a mention can't clear anything.
// Counts teams, not answers: a team with answers for v1 and v2 counts once.
const teams = (xs) => new Set(xs.map((x) => norm(x.consumer))).size;

// `max`: the issue context shows about 28 characters before cutting the lozenge off, so there the least
// important parts are dropped instead (waiting, then "+N more"); the byline has room for the full label.
export function mentionStatus(summary, others = 0, max = 255) {
  const depend = teams(summary.depend);
  const waiting = teams(summary.unanswered);
  const parts = [];
  if (depend) parts.push(`${depend} depend`);
  if (waiting) parts.push(`${waiting} waiting`);
  if (!parts.length) parts.push(summary.notDependent.length ? `${teams(summary.notDependent)} don't depend` : 'no answers yet');
  let more = others ? ` (+${others} more)` : '';
  const label = () => `${summary.provider}: ${parts.join(' · ')}${more}`;
  while (label().length > max && (more || parts.length > 1)) { if (more) more = ''; else parts.pop(); }
  const type = depend ? 'removed' : waiting ? 'inprogress' : 'default';
  return { type: 'lozenge', value: { label: label().slice(0, 255), type } };
}

// Issue-context lozenges sit next to the "Unwind" title, so they don't repeat it.
// Lozenge for a case issue, from answers and open questions only (scans are per user; this runs for anyone).
export function caseStatus(change, assertions, pending) {
  const d = decide(change, [], assertions, pending);
  const s = d.summary;
  if (d.status === 'blocked') return { type: 'lozenge', value: { label: `Blocked · ${plural(d.rows.filter((r) => r.outcome === 'blocks').length, 'team depends', 'teams depend')}`, type: 'removed' } };
  if (d.status === 'unresolved') return { type: 'lozenge', value: { label: `Unresolved · ${s.awaiting} waiting${s.questionsNeeded ? ` · ${s.questionsNeeded} to ask` : ''}`, type: 'inprogress' } };
  if (d.status === 'eligible_for_approval') return { type: 'lozenge', value: { label: 'Ready for owner approval', type: 'success' } };
  return { type: 'lozenge', value: { label: 'No known consumers yet', type: 'default' } };
}

export function questionStatus(q) {
  return q.answeredAt
    ? { type: 'lozenge', value: { label: 'Answered', type: 'success' } }
    : { type: 'lozenge', value: { label: `Waiting for ${q.consumer}`.slice(0, 255), type: 'inprogress' } };
}

export const NO_MENTION_STATUS = { type: 'lozenge', value: { label: 'No known API mentioned', type: 'default' } };
