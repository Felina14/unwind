import test from 'node:test';
import assert from 'node:assert/strict';
import { countMentions, findProviders, providerSummary, mentionStatus, caseStatus, questionStatus } from '../src/lib/mentions.js';
import { buildRegistry } from '../src/lib/registry.js';

const reg = buildRegistry(
  [{ issueKey: 'ENG-5', provider: 'CustomerSync', aliases: ['customer-sync', '/v1/export'] }, { issueKey: 'ENG-20', provider: 'Ledger', aliases: [] }],
  [], [],
);

test('whole-name matches only, any known name', () => {
  assert.equal(countMentions('Calls CustomerSync. Then customersync again.', 'CustomerSync'), 2);
  assert.equal(countMentions('The CustomerSyncer job', 'CustomerSync'), 0);
  assert.equal(countMentions("CustomerSync's export", 'CustomerSync'), 1);
  assert.equal(countMentions('GET /v1/export?x=1', '/v1/export'), 1);
  assert.equal(countMentions('ab', 'ab'), 0); // too short to trust
  assert.deepEqual(findProviders(reg, 'hits customer-sync and CustomerSync; ledger once'), [{ provider: 'CustomerSync', count: 2 }, { provider: 'Ledger', count: 1 }]);
  assert.deepEqual(findProviders(reg, 'nothing relevant here'), []);
});

const assertions = [
  { provider: 'CustomerSync', consumer: 'Claims Pilot', status: 'dependent', confirmedAt: '2026-12-04' },
  { provider: 'CustomerSync', consumer: 'Partner Portal', status: 'dependent', confirmedAt: '2026-12-04', supersededBy: 'n' },
  { provider: 'CustomerSync', consumer: 'Legacy Crm Sync', status: 'not_dependent', confirmedAt: '2026-12-04' },
];
const questions = [
  { provider: 'CustomerSync', consumer: 'Partner Portal', questionKey: 'ENG-16', answeredAt: null },
  { provider: 'CustomerSync', consumer: 'Billing Recon', questionKey: 'ENG-14', answeredAt: '2026-12-04' },
];

test('summary counts current answers and unanswered questions', () => {
  const s = providerSummary('customersync', assertions, questions);
  assert.deepEqual(s.depend.map((x) => x.consumer), ['Claims Pilot']);
  assert.deepEqual(s.notDependent.map((x) => x.consumer), ['Legacy Crm Sync']);
  assert.deepEqual(s.unanswered.map((x) => x.questionKey), ['ENG-16']);
  const st = mentionStatus(s, 1);
  assert.equal(st.value.label, 'customersync: 1 depend · 1 waiting (+1 more)');
  const twice = providerSummary('X', [
    { provider: 'X', consumer: 'Billing Recon', status: 'dependent', scope: { versions: ['v1'] } },
    { provider: 'X', consumer: 'billing recon', status: 'dependent', scope: { versions: ['v2'] } },
  ], []);
  assert.equal(mentionStatus(twice).value.label, 'X: 1 depend'); // one team, answers for two versions
  assert.equal(st.value.type, 'removed');
  // Issue context: drop the least important parts to fit, never cut a word.
  const both = providerSummary('CustomerSync', [{ provider: 'CustomerSync', consumer: 'A', status: 'dependent' }], [{ provider: 'CustomerSync', consumer: 'B' }]);
  assert.equal(mentionStatus(both, 1, 28).value.label, 'CustomerSync: 1 depend');
  assert.equal(mentionStatus(both, 0, 255).value.label, 'CustomerSync: 1 depend · 1 waiting');
});

test('a mention is never shown green', () => {
  const s = providerSummary('Ledger', [{ provider: 'Ledger', consumer: 'X', status: 'not_dependent' }], []);
  assert.equal(mentionStatus(s).value.label, "Ledger: 1 don't depend");
  assert.notEqual(mentionStatus(s).value.type, 'success');
  assert.equal(mentionStatus(providerSummary('Ledger', [], [])).value.label, 'Ledger: no answers yet');
});

test('case and question lozenges', () => {
  const change = { provider: 'CustomerSync', kind: 'retire', version: 'v1', environment: 'prod', interfaces: [] };
  const a = [{ provider: 'CustomerSync', consumer: 'Claims Pilot', status: 'dependent', scope: { versions: ['v1'], environments: ['prod'], interfaces: ['*'] }, confirmedAt: '2026-12-04' }];
  assert.match(caseStatus(change, a, []).value.label, /^Blocked · 1 team depends/);
  assert.match(caseStatus(change, [], [{ consumer: 'X' }]).value.label, /^Unresolved · 1 waiting/);
  assert.equal(caseStatus(change, [], []).value.label, 'No known consumers yet');
  assert.match(questionStatus({ consumer: 'Partner Portal' }).value.label, /^Waiting for Partner Portal$/);
  assert.equal(questionStatus({ answeredAt: 'x' }).value.type, 'success');
});
