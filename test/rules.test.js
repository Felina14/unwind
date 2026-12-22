// Tests the demo story: three changes to CustomerSync, one shared memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applicability, decide, mayAnswer, openQuestionsFor, mayChangeAnswer, unknownFields, doneTransition } from '../src/lib/rules.js';

const NOW = new Date('2026-12-20T00:00:00Z');
const A = (o) => ({ provider: 'CustomerSync', confirmedAt: '2026-12-05T10:00:00Z', confirmedBy: 'acc-1', ...o });

// Answers captured during change 1 (v1 retirement).
const memory = [
  A({ id: 'a1', consumer: 'Claims Pilot', status: 'dependent',
      scope: { versions: ['v1'], environments: ['prod'], interfaces: ['export_status', 'export_date'] } }),
  A({ id: 'a2', consumer: 'Billing Recon', status: 'dependent',
      scope: { versions: ['v1'], environments: ['prod'], interfaces: ['customer_lookup'] } }),
  A({ id: 'a3', consumer: 'Partner Portal', status: 'dependent',
      scope: { versions: ['v1'], environments: ['*'], interfaces: ['*'] } }),
  A({ id: 'a4', consumer: 'Legacy CRM Sync', status: 'not_dependent',
      scope: { versions: ['*'], environments: ['*'], interfaces: ['*'] } }),
];

test('change 1: retirement with no memory asks every suspect', () => {
  const r = decide(
    { provider: 'CustomerSync', kind: 'retire', version: 'v1', environment: 'prod' },
    [{ consumer: 'Claims Pilot' }, { consumer: 'Billing Recon' }, { consumer: 'Partner Portal' }, { consumer: 'Legacy CRM Sync' }],
    [], [], NOW
  );
  assert.equal(r.status, 'unresolved');
  assert.equal(r.summary.questionsNeeded, 4);
  assert.equal(r.summary.reused, 0);
});

test('change 1 after answers: confirmed dependents block retirement', () => {
  const r = decide({ provider: 'CustomerSync', kind: 'retire', version: 'v1', environment: 'prod' }, [], memory, [], NOW);
  assert.equal(r.status, 'blocked');
  assert.equal(r.summary.blocks, 3);
  assert.equal(r.summary.cleared, 1);
  assert.equal(r.summary.questionsNeeded, 0);
});

test('change 2: field rename reuses memory and asks only the coarse answer', () => {
  const r = decide(
    { provider: 'CustomerSync', kind: 'breaking', version: 'v1', environment: 'prod', interfaces: ['export_status'] },
    [], memory, [], NOW
  );
  const by = Object.fromEntries(r.rows.map((x) => [x.consumer, x.outcome]));
  assert.equal(by['Claims Pilot'], 'blocks');      // field-level answer covers export_status
  assert.equal(by['Billing Recon'], 'cleared');    // depends only on customer_lookup
  assert.equal(by['Partner Portal'], 'ask');       // API-level answer can't say if this field matters
  assert.equal(by['Legacy CRM Sync'], 'cleared');  // confirmed not dependent at all
  assert.equal(r.summary.questionsNeeded, 1);
  assert.equal(r.status, 'blocked');
});

test('change 3: v2 change ignores v1 answers and recomputes questions', () => {
  const r = decide(
    { provider: 'CustomerSync', kind: 'breaking', version: 'v2', environment: 'prod', interfaces: ['export_status'] },
    [], memory, [], NOW
  );
  const by = Object.fromEntries(r.rows.map((x) => [x.consumer, x.outcome]));
  assert.equal(by['Claims Pilot'], 'ask');
  assert.equal(by['Billing Recon'], 'ask');
  assert.equal(by['Partner Portal'], 'ask');
  assert.equal(by['Legacy CRM Sync'], 'cleared');  // its scope covers every version
  assert.equal(r.summary.questionsNeeded, 3);
});

test('silence is never consent: pending question keeps the case unresolved', () => {
  const r = decide(
    { provider: 'CustomerSync', kind: 'retire', version: 'v1' },
    [{ consumer: 'New Team' }], [], [{ consumer: 'New Team' }], NOW
  );
  assert.equal(r.rows[0].outcome, 'awaiting');
  assert.equal(r.status, 'unresolved');
});

test('superseded and expired answers are not reused', () => {
  const old = A({ id: 'x', consumer: 'C', status: 'not_dependent', scope: {}, supersededBy: 'y' });
  const exp = A({ id: 'z', consumer: 'C', status: 'not_dependent', scope: {}, validUntil: '2026-12-10T00:00:00Z' });
  const ch = { provider: 'CustomerSync', kind: 'retire', version: 'v1' };
  assert.equal(applicability(old, ch, NOW).reason, 'superseded');
  assert.equal(applicability(exp, ch, NOW).reason, 'expired');
  assert.equal(decide(ch, [], [old, exp], [], NOW).rows[0].outcome, 'ask');
});

test('newest answer wins: a later migration answer clears an old dependency', () => {
  const ch = { provider: 'CustomerSync', kind: 'retire', version: 'v1' };
  const older = A({ id: 'o', consumer: 'C', status: 'dependent', scope: {}, confirmedAt: '2026-12-01T00:00:00Z' });
  const newer = A({ id: 'n', consumer: 'C', status: 'not_dependent', scope: {}, confirmedAt: '2026-12-15T00:00:00Z' });
  const r = decide(ch, [], [older, newer], [], NOW);
  assert.equal(r.rows[0].outcome, 'cleared');
  assert.equal(r.status, 'eligible_for_approval');
});

test('an unsure answer forces a new question', () => {
  const ch = { provider: 'CustomerSync', kind: 'retire', version: 'v1' };
  const u = A({ id: 'u', consumer: 'C', status: 'unsure', scope: {} });
  assert.equal(decide(ch, [], [u], [], NOW).rows[0].outcome, 'ask');
});

test('discovery candidates merge with remembered consumers (case-insensitive)', () => {
  const r = decide(
    { provider: 'CustomerSync', kind: 'retire', version: 'v1', environment: 'prod' },
    [{ consumer: 'claims pilot', evidence: [{ url: 'u1' }] }, { consumer: 'Brand New Team' }],
    memory, [], NOW
  );
  assert.equal(r.summary.consumers, 5);
  assert.equal(r.rows.find((x) => x.consumer === 'Brand New Team').outcome, 'ask');
});

test('no candidates and no memory is not approval', () => {
  const r = decide({ provider: 'CustomerSync', kind: 'retire', version: 'v1' }, [], [], [], NOW);
  assert.equal(r.status, 'no_known_consumers');
  assert.equal(r.rows.length, 0);
});

test('a consumer with an open question stays even when a re-scan cannot see it', () => {
  const change = { provider: 'CustomerSync', kind: 'retire', version: 'v1', environment: 'prod' };
  const r = decide(change, [{ consumer: 'Billing Recon', evidence: [] }], [], [{ consumer: 'Partner Portal' }], NOW);
  const by = Object.fromEntries(r.rows.map((x) => [x.consumer, x.outcome]));
  assert.equal(by['Partner Portal'], 'awaiting');
  assert.equal(by['Billing Recon'], 'ask');
  assert.equal(r.status, 'unresolved');
});

test('only the assignee may answer; unassigned questions are open to anyone', () => {
  assert.equal(mayAnswer('acc-feli', 'acc-feli'), true);
  assert.equal(mayAnswer('acc-feli', 'acc-felina'), false);
  assert.equal(mayAnswer('acc-feli', null), false);
  assert.equal(mayAnswer(null, 'acc-felina'), true);
});

test('another change\'s open question to the same team counts as waiting, not a new question', () => {
  const retire = { questionKey: 'Q-11', caseKey: 'C-8', consumer: 'Billing Recon', provider: 'CustomerSync', version: 'v1' };
  const other = { questionKey: 'Q-20', caseKey: 'C-8', consumer: 'Claims Pilot', provider: 'CustomerSync', version: 'v2' };
  const answered = { questionKey: 'Q-12', caseKey: 'C-8', consumer: 'Partner Portal', provider: 'CustomerSync', version: 'v1', answeredAt: '2026-12-01' };
  const elsewhere = { questionKey: 'Q-30', caseKey: 'C-5', consumer: 'Billing Recon', provider: 'LedgerAPI', version: 'v1' };
  const ch = { provider: 'CustomerSync', kind: 'breaking', version: 'v1', environment: 'prod', interfaces: ['export_status'] };
  const open = openQuestionsFor(ch, 'C-9', [retire, other, answered, elsewhere]);
  assert.deepEqual(open.map((q) => q.questionKey), ['Q-11']);
  const r = decide(ch, [{ consumer: 'Billing Recon' }, { consumer: 'Claims Pilot' }], [], open, NOW);
  const row = (n) => r.rows.find((x) => x.consumer === n);
  assert.equal(row('Billing Recon').outcome, 'awaiting');
  assert.deepEqual(row('Billing Recon').asked, { questionKey: 'Q-11', caseKey: 'C-8' });
  assert.equal(row('Claims Pilot').outcome, 'ask'); // v2 question doesn't cover v1
  assert.equal(r.summary.questionsNeeded, 1);
});

test('own open question comes first; an unknown version matches any', () => {
  const mine = { questionKey: 'Q-2', caseKey: 'C-9', consumer: 'A', provider: 'X', version: 'v1' };
  const theirs = { questionKey: 'Q-1', caseKey: 'C-8', consumer: 'A', provider: 'X', version: null };
  const open = openQuestionsFor({ provider: 'X', version: 'v1' }, 'C-9', [theirs, mine]);
  assert.deepEqual(open.map((q) => q.questionKey), ['Q-2', 'Q-1']);
  assert.equal(decide({ provider: 'X', kind: 'retire', version: 'v1' }, [], [], open, NOW).rows[0].asked.questionKey, 'Q-2');
});

test('an answer to the other change\'s question that does not cover this change sends the team back to ask', () => {
  const q = { questionKey: 'Q-11', caseKey: 'C-8', consumer: 'A', provider: 'X', version: 'v1', answeredAt: '2026-12-02' };
  const ans = { id: 'a1', provider: 'X', consumer: 'A', status: 'dependent', confirmedAt: '2026-12-02T00:00:00Z', questionKey: 'Q-11',
    scope: { versions: ['v1'], environments: ['staging'], interfaces: ['*'] } };
  const ch = { provider: 'X', kind: 'breaking', version: 'v1', environment: 'prod', interfaces: ['f'] };
  const r = decide(ch, [], [ans], openQuestionsFor(ch, 'C-9', [q]), NOW);
  assert.equal(r.rows[0].outcome, 'ask');
});

test('only the assignee changes an answer; unassigned: only the person who gave it', () => {
  assert.equal(mayChangeAnswer('acc-1', 'acc-1', 'acc-9'), true);
  assert.equal(mayChangeAnswer('acc-1', 'acc-2', 'acc-2'), false);
  assert.equal(mayChangeAnswer(null, 'acc-2', 'acc-2'), true);
  assert.equal(mayChangeAnswer(null, 'acc-3', 'acc-2'), false);
  assert.equal(mayChangeAnswer(null, null, null), false);
});

test('unknown field names are flagged for a typo check, never for * or with nothing known', () => {
  const known = ['export_status', 'export_date', 'customer_lookup'];
  assert.deepEqual(unknownFields(['export_statuscustomer_lookup', 'Export_Status', '*'], known), ['export_statuscustomer_lookup']);
  assert.deepEqual(unknownFields(['anything'], []), []);
});

test('doneTransition: picks by status category, not by name; null when none', () => {
  const t = (id, name, cat, isAvailable = true) => ({ id, name, isAvailable, to: { name, statusCategory: { key: cat } } });
  assert.equal(doneTransition([t('11', 'To Do', 'new'), t('21', 'In Progress', 'indeterminate'), t('31', 'Closed', 'done')]).id, '31');
  assert.equal(doneTransition([t('41', 'Done', 'indeterminate'), t('51', 'Resolved', 'done')]).id, '51');
  assert.equal(doneTransition([t('31', 'Done', 'done', false)]), null);
  assert.equal(doneTransition([t('11', 'To Do', 'new')]), null);
  assert.equal(doneTransition(), null);
});
