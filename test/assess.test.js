// assess-change reply for the Rovo agent and MCP clients: reasons, issue keys, and "no record" never reads as unused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessReply, resolveProvider, NO_RECORD_TEXT } from '../src/lib/assess.js';

const SITE = 'https://example.atlassian.net';
// The judge demo after one answer: Billing Recon depends on customer_lookup only (answered on KAN-11);
// Claims Pilot and Legacy Crm Sync were asked on KAN-12 and KAN-10 and haven't answered.
const data = {
  cases: [
    { issueKey: 'KAN-8', provider: 'CustomerSync', aliases: [], kind: 'retire', version: 'v1', environment: 'prod', interfaces: [] },
    { issueKey: 'KAN-9', provider: 'CustomerSync', aliases: [], kind: 'breaking', version: 'v1', environment: 'prod', interfaces: ['export_status'] },
  ],
  assertions: [
    { id: 'a1', provider: 'CustomerSync', consumer: 'Billing Recon', status: 'dependent', confirmedAt: '2026-12-08T10:00:00Z', confirmedBy: 'acc-1',
      scope: { versions: ['v1'], environments: ['prod'], interfaces: ['customer_lookup'] }, questionKey: 'KAN-11', caseKey: 'KAN-8' },
  ],
  questions: [
    { questionKey: 'KAN-12', caseKey: 'KAN-8', consumer: 'Claims Pilot', provider: 'CustomerSync', version: 'v1', interfaces: [] },
    { questionKey: 'KAN-10', caseKey: 'KAN-8', consumer: 'Legacy Crm Sync', provider: 'CustomerSync', version: 'v1', interfaces: [] },
    { questionKey: 'KAN-11', caseKey: 'KAN-8', consumer: 'Billing Recon', provider: 'CustomerSync', version: 'v1', interfaces: [], answeredAt: '2026-12-08T10:00:00Z' },
  ],
};

test('rename export_status: Billing cleared with its fields named; waiting teams carry their question keys and links', () => {
  const r = assessReply({ provider: 'CustomerSync', version: 'v1', environment: 'prod', interfaces: 'export_status' }, data, SITE);
  assert.equal(r.status, 'unresolved');
  const by = Object.fromEntries(r.consumers.map((c) => [c.consumer, c]));
  assert.equal(by['Billing Recon'].outcome, 'cleared');
  assert.match(by['Billing Recon'].reason, /uses customer_lookup only/);
  assert.deepEqual(by['Billing Recon'].issueKeys, ['KAN-11', 'KAN-8']);
  assert.equal(by['Claims Pilot'].outcome, 'awaiting');
  assert.equal(by['Claims Pilot'].questionKey, 'KAN-12');
  assert.match(by['Claims Pilot'].reason, /KAN-12, not answered yet/);
  assert.deepEqual(by['Claims Pilot'].links, [`${SITE}/browse/KAN-12`, `${SITE}/browse/KAN-8`]);
  assert.equal(by['Legacy Crm Sync'].questionKey, 'KAN-10');
  assert.deepEqual(r.changeIssues, ['KAN-8', 'KAN-9']);
});

test('retirement: a team that depends blocks, with its scope in the reason', () => {
  const r = assessReply({ provider: 'customersync', version: 'v1' }, data, SITE);
  assert.equal(r.status, 'blocked');
  const billing = r.consumers.find((c) => c.consumer === 'Billing Recon');
  assert.equal(billing.outcome, 'blocks');
  assert.match(billing.reason, /we depend on it.*fields customer_lookup/);
});

test('an API with nothing on record says so: never an empty list that reads as unused', () => {
  const r = assessReply({ provider: 'OrdersAPI', version: 'v2' }, data, SITE);
  assert.equal(r.status, 'no_record');
  assert.equal(r.message, NO_RECORD_TEXT);
  assert.match(r.message, /Unknown ≠ unused/);
  assert.deepEqual(r.consumers, []);
  assert.equal(assessReply({ provider: '' }, data).status, 'no_record');
});

test('an API on record but with no team for this scope is still unknown, not eligible', () => {
  // A case was set up but nobody has been asked or answered yet.
  const r = assessReply({ provider: 'CustomerSync', version: 'v1' }, { cases: data.cases, assertions: [], questions: [] }, SITE);
  assert.equal(r.status, 'no_known_consumers');
  assert.equal(r.consumers.length, 0);
  assert.match(r.message, /Unknown ≠ unused/);
  // An answer about v1 says nothing about v2: that team is "ask", with the reason.
  const v2 = assessReply({ provider: 'CustomerSync', version: 'v2' }, { ...data, questions: [] }, SITE);
  const billing = v2.consumers.find((c) => c.consumer === 'Billing Recon');
  assert.equal(billing.outcome, 'ask');
  assert.match(billing.reason, /No usable answer/);
  assert.equal(billing.questionKey, 'KAN-11'); // where the answer that can't be reused was given
});

test('aliases resolve to the provider; no site means no links but keys stay', () => {
  const d = { ...data, cases: [{ ...data.cases[0], aliases: ['customer-sync'] }] };
  assert.equal(resolveProvider('Customer-Sync', d), 'CustomerSync');
  const r = assessReply({ provider: 'customer-sync', version: 'v1', interfaces: 'export_status' }, d, '');
  assert.equal(r.provider, 'CustomerSync');
  assert.deepEqual(r.consumers.find((c) => c.consumer === 'Claims Pilot').links, []);
  assert.equal(r.consumers.find((c) => c.consumer === 'Claims Pilot').questionKey, 'KAN-12');
});

test('the reply never says safe to change', () => {
  const r = assessReply({ provider: 'CustomerSync', version: 'v1', interfaces: 'export_status' }, data, SITE);
  assert.doesNotMatch(JSON.stringify(r), /safe to (change|delete)/i);
});
