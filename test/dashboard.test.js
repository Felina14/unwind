import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboard, buildApiDetail } from '../src/lib/dashboard.js';

// The demo story in miniature: ENG-5 retires CustomerSync v1 and asks three teams; ENG-6 renames export_status on
// v1 later and reuses those answers; one team registered itself from a comment; one question is still open.
const now = new Date('2026-12-10T12:00:00Z');
const cases = [
  { issueKey: 'ENG-5', provider: 'CustomerSync', aliases: ['/v1/export'], kind: 'retire', version: 'v1', environment: 'prod', updatedAt: '2026-12-01' },
  { issueKey: 'ENG-6', provider: 'CustomerSync', aliases: [], kind: 'breaking', version: 'v1', environment: 'prod', interfaces: 'export_status', updatedAt: '2026-12-02' },
];
const scope = (versions, interfaces = ['*']) => ({ versions, environments: ['prod'], interfaces });
const assertions = [
  { id: 'a1', provider: 'CustomerSync', consumer: 'Claims Pilot', status: 'dependent', scope: scope(['v1'], ['export_status', 'export_date']), confirmedAt: '2026-12-03', confirmedBy: 'u1', questionKey: 'ENG-7', caseKey: 'ENG-5' },
  { id: 'a2', provider: 'CustomerSync', consumer: 'Legacy Crm Sync', status: 'not_dependent', scope: scope(['v1']), confirmedAt: '2026-12-03', confirmedBy: 'u2', questionKey: 'ENG-8', caseKey: 'ENG-5' },
  { id: 'a0', provider: 'CustomerSync', consumer: 'Legacy Crm Sync', status: 'unsure', scope: scope(['v1']), confirmedAt: '2026-12-02', supersededBy: 'a2', questionKey: 'ENG-9', caseKey: 'ENG-5' },
  { id: 'a3', provider: 'CustomerSync', consumer: 'Fraud Signals', status: 'dependent', scope: scope(['v1'], ['/v1/export']), confirmedAt: '2026-12-04', confirmedBy: 'u3', sourceKey: 'ENG-30' },
];
const questions = [
  { questionKey: 'ENG-7', caseKey: 'ENG-5', provider: 'CustomerSync', consumer: 'Claims Pilot', version: 'v1', askedAt: '2026-12-01', answeredAt: '2026-12-03' },
  { questionKey: 'ENG-10', caseKey: 'ENG-5', provider: 'CustomerSync', consumer: 'Partner Portal', version: 'v1', askedAt: '2026-12-01', due: '2026-12-06' },
];

test('KPIs count real records only', () => {
  const d = buildDashboard({ cases, assertions, questions, now });
  assert.equal(d.kpis.apis, 1);
  assert.deepEqual(d.kpis.dependencies, { count: 2, teams: 2 }); // Claims Pilot, Fraud Signals
  assert.deepEqual(d.kpis.waiting, { count: 1, overdue: 1 }); // Partner Portal, due 6 Dec
  // ENG-5: its own answers (Claims Pilot, Legacy) don't count; Fraud Signals' registration does.
  // ENG-6: Claims Pilot (ENG-5's answer, field touched) and Legacy Crm Sync and Fraud Signals reused.
  const e5 = d.changes.find((c) => c.issueKey === 'ENG-5');
  const e6 = d.changes.find((c) => c.issueKey === 'ENG-6');
  assert.equal(e5.fromMemory, 1);
  assert.equal(e5.status, 'blocked');
  assert.equal(e6.fromMemory, e6.summary.reused);
  assert.equal(d.kpis.avoided.count, e5.fromMemory + e6.fromMemory);
  assert.equal(d.kpis.avoided.of, e5.summary.consumers + e6.summary.consumers);
});

test('API row, waiting list and activity', () => {
  const d = buildDashboard({ cases, assertions, questions, now });
  assert.deepEqual(
    (({ provider, slug, depend, waiting, notDependent, unsure, openChanges }) => ({ provider, slug, depend, waiting, notDependent, unsure, openChanges }))(d.apis[0]),
    { provider: 'CustomerSync', slug: 'customersync', depend: 2, waiting: 1, notDependent: 1, unsure: 0, openChanges: 2 },
  );
  assert.deepEqual(d.apis[0].aliases, ['/v1/export']);
  assert.equal(d.apis[0].lastConfirmed, '2026-12-04');
  assert.deepEqual(d.waiting.map((w) => [w.questionKey, w.overdue]), [['ENG-10', true]]);
  assert.equal(d.activity[0].type, 'registration');
  assert.ok(d.activity.some((x) => x.type === 'superseded' && x.consumer === 'Legacy Crm Sync'));
});

test('empty ledger gives zeros, not made-up numbers', () => {
  const d = buildDashboard({ now });
  assert.deepEqual(d.kpis, { apis: 0, dependencies: { count: 0, teams: 0 }, waiting: { count: 0, overdue: 0 }, avoided: { count: 0, of: 0, cases: 0 } });
  assert.deepEqual([d.apis, d.changes, d.waiting, d.activity], [[], [], [], []]);
});

test('API detail: teams × versions, waiting cells, history and the Rovo text', () => {
  const d = buildApiDetail('customersync', { cases, assertions, questions, now });
  assert.deepEqual(d.versions, ['v1']);
  assert.deepEqual(d.teams.map((t) => t.consumer), ['Claims Pilot', 'Fraud Signals', 'Partner Portal', 'Legacy Crm Sync']);
  const claims = d.teams[0].cells.v1;
  assert.equal(claims.status, 'dependent');
  assert.deepEqual(claims.interfaces, ['export_status', 'export_date']);
  assert.equal(claims.key, 'ENG-7');
  assert.equal(d.teams[1].cells.v1.source, 'registration');
  assert.deepEqual(d.teams[2].cells.v1, { status: 'waiting', key: 'ENG-10', due: '2026-12-06', overdue: true });
  assert.deepEqual(d.superseded.map((s) => [s.consumer, s.status]), [['Legacy Crm Sync', 'unsure']]);
  assert.match(d.rovoText, /Teams that still depend on CustomerSync/);
  assert.equal(buildApiDetail('nope', { cases, assertions, questions, now }), null);
});
