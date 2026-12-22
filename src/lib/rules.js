// Unwind decision engine: pure functions, no Forge imports, unit-tested.
//
// An ASSERTION is a scoped, attributed answer from a consumer's owner:
//   { id, provider, consumer, status: 'dependent'|'not_dependent'|'unsure',
//     scope: { versions: ['v1'] | ['*'], environments: ['prod'] | ['*'],
//              interfaces: ['export_status'] | ['*'] },
//     confirmedBy, confirmedAt, validUntil?, supersededBy?, evidence: [] }
//
// A CHANGE is what someone proposes to do to a provider:
//   { provider, kind: 'retire'|'breaking', version, environment, interfaces: [] }
//   kind 'retire' affects the whole provider version; 'breaking' affects listed interfaces.

const ANY = '*';

const norm = (s) => String(s || '').trim().toLowerCase();
const list = (xs) => (xs && xs.length ? xs.map(norm) : [ANY]);
const covers = (scopeList, value) => {
  const l = list(scopeList);
  return l.includes(ANY) || !value || l.includes(norm(value));
};

/**
 * Does a past answer still apply to this change?
 * Returns { applies, reason } where reason is one of:
 *  'different_provider' | 'superseded' | 'expired' | 'version_out_of_scope' |
 *  'environment_out_of_scope' | 'interface_not_touched' | 'coarse_answer' | 'applies'
 */
function applicability(assertion, change, now = new Date()) {
  if (norm(assertion.provider) !== norm(change.provider)) {
    return { applies: false, reason: 'different_provider' };
  }
  if (assertion.supersededBy) return { applies: false, reason: 'superseded' };
  if (assertion.validUntil && new Date(assertion.validUntil) < now) {
    return { applies: false, reason: 'expired' };
  }
  const scope = assertion.scope || {};
  if (!covers(scope.versions, change.version)) {
    return { applies: false, reason: 'version_out_of_scope' };
  }
  if (!covers(scope.environments, change.environment)) {
    return { applies: false, reason: 'environment_out_of_scope' };
  }
  if (change.kind === 'retire') return { applies: true, reason: 'applies' };

  // Breaking change on specific interfaces.
  const touched = (change.interfaces || []).map(norm);
  const used = list(scope.interfaces);
  if (used.includes(ANY)) {
    // Owner confirmed dependence on the API as a whole, not on these fields.
    // A 'dependent' answer at API level can't tell us whether this field matters.
    // A 'not_dependent' answer at API level does clear every field.
    return assertion.status === 'not_dependent'
      ? { applies: true, reason: 'applies' }
      : { applies: false, reason: 'coarse_answer' };
  }
  if (touched.length === 0) return { applies: false, reason: 'coarse_answer' };
  const overlap = touched.some((f) => used.includes(f));
  return overlap
    ? { applies: true, reason: 'applies' }
    : { applies: false, reason: 'interface_not_touched' };
}

/**
 * Decide a change.
 * candidates: [{ consumer, evidence: [...] }] from discovery (may be empty)
 * assertions: all stored assertions (any provider)
 * pending:    [{ consumer }] questions already sent and not yet answered
 *
 * Every consumer gets exactly one outcome:
 *  'blocks'   – an applicable 'dependent' answer exists
 *  'cleared'  – an applicable 'not_dependent' answer, or a dependent answer whose
 *               scope doesn't touch this change
 *  'awaiting' – a question is out and unanswered (silence is NOT consent)
 *  'ask'      – no usable answer; a new question is needed
 */
function decide(change, candidates = [], assertions = [], pending = [], now = new Date()) {
  const byConsumer = new Map();
  const add = (name) => {
    const k = norm(name);
    if (!byConsumer.has(k)) byConsumer.set(k, { consumer: name, evidence: [], assertions: [] });
    return byConsumer.get(k);
  };
  for (const c of candidates) add(c.consumer).evidence.push(...(c.evidence || []));
  for (const a of assertions) {
    if (norm(a.provider) === norm(change.provider)) add(a.consumer).assertions.push(a);
  }
  // A consumer with an open question stays on the case even if a later scan can't see it
  // (a reader without access, or deleted evidence). Silence is unknown, not absence.
  for (const p of pending) add(p.consumer);
  // First open question per team: openQuestionsFor() puts this change's own questions first.
  const pendingBy = new Map();
  for (const p of pending) if (!pendingBy.has(norm(p.consumer))) pendingBy.set(norm(p.consumer), p);

  const rows = [];
  for (const entry of byConsumer.values()) {
    // Newest answer first.
    const sorted = [...entry.assertions].sort(
      (x, y) => new Date(y.confirmedAt) - new Date(x.confirmedAt)
    );
    let outcome = null;
    let basis = null;
    const skipped = [];
    for (const a of sorted) {
      const ap = applicability(a, change, now);
      if (ap.applies) {
        if (a.status === 'dependent') outcome = 'blocks';
        else if (a.status === 'not_dependent') outcome = 'cleared';
        else { skipped.push({ id: a.id, reason: 'unsure' }); continue; }
        basis = { assertionId: a.id, confirmedBy: a.confirmedBy, confirmedAt: a.confirmedAt };
        break;
      }
      if (ap.reason === 'interface_not_touched' && a.status === 'dependent') {
        outcome = 'cleared';
        basis = { assertionId: a.id, confirmedBy: a.confirmedBy, confirmedAt: a.confirmedAt, note: 'depends on other interfaces only' };
        break;
      }
      skipped.push({ id: a.id, reason: ap.reason });
    }
    const q = pendingBy.get(norm(entry.consumer));
    if (!outcome) outcome = q ? 'awaiting' : 'ask';
    const asked = outcome === 'awaiting' && q.questionKey ? { questionKey: q.questionKey, caseKey: q.caseKey || null } : null;
    rows.push({ consumer: entry.consumer, outcome, basis, skipped, evidence: entry.evidence, asked });
  }

  const count = (o) => rows.filter((r) => r.outcome === o).length;
  // No known consumers is never approval: it may only mean nobody has looked or answered yet.
  const status = rows.length === 0
    ? 'no_known_consumers'
    : count('blocks') > 0
      ? 'blocked'
      : count('ask') + count('awaiting') > 0 ? 'unresolved' : 'eligible_for_approval';

  return {
    status,
    rows,
    summary: {
      consumers: rows.length,
      reused: rows.filter((r) => r.basis).length,
      questionsNeeded: count('ask'),
      awaiting: count('awaiting'),
      blocks: count('blocks'),
      cleared: count('cleared'),
    },
  };
}

export { applicability, decide, ANY };

/**
 * Open questions that count as "waiting" for a change: its own, plus another change's open question to the same
 * team about the same provider and version (an unknown version on either side counts as the same). Asking that
 * team again would send a second task about one API. Its answer's scope then decides whether it covers this
 * change too; if it doesn't, the team goes back to "ask". Own questions come first.
 */
export function openQuestionsFor(change, caseKey, questions = []) {
  const p = norm(change.provider);
  const v = norm(change.version);
  const own = (q) => q.caseKey === caseKey;
  return questions
    .filter((q) => !q.answeredAt && norm(q.provider) === p && (own(q) || !v || !norm(q.version) || norm(q.version) === v))
    .sort((a, b) => own(b) - own(a));
}

// Who may answer a question: its current Jira assignee; anyone if it is unassigned. Code owns this decision.
export function mayAnswer(assigneeId, viewerId) {
  if (!assigneeId) return true;
  return !!viewerId && assigneeId === viewerId;
}

/**
 * Who may change an answer already given. The question's assignee may; on an unassigned question only the person
 * who gave the answer may. A change never edits the old answer: it is saved as a new answer that supersedes it.
 */
export function mayChangeAnswer(assigneeId, viewerId, answeredBy) {
  if (!viewerId) return false;
  return assigneeId ? assigneeId === viewerId : !!answeredBy && answeredBy === viewerId;
}

/**
 * Field names an owner typed that Unwind hasn't seen for this provider (from changes and earlier answers), so the
 * form can ask "Typo?". Advisory only: a new field is allowed. '*' and an empty known list never warn.
 */
export function unknownFields(typed = [], known = []) {
  const k = new Set(known.map(norm).filter((x) => x && x !== '*'));
  if (!k.size) return [];
  return typed.filter((t) => norm(t) && norm(t) !== '*' && !k.has(norm(t)));
}

/**
 * The transition that closes an answered question task: the first available one whose target status is in
 * Jira's "done" category. Chosen by category, never by status name, because sites name their statuses
 * differently. Null when there is none (custom workflow, or no permission): the caller leaves the task as it is.
 */
export function doneTransition(transitions = []) {
  return transitions.find((t) => t && t.isAvailable !== false && t.to?.statusCategory?.key === 'done') || null;
}
