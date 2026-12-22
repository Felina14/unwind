import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRegistry, knownNames, reasonText } from '../src/lib/registry.js';

const cases = [
  { issueKey: 'ENG-5', provider: 'CustomerSync', aliases: ['customer-sync', '/v1/export'] },
  { issueKey: 'ENG-12', provider: 'customersync', aliases: ['customer-sync'] },
  { issueKey: 'ENG-20', provider: 'BillingAPI', aliases: [] },
];
const assertions = [
  { provider: 'CustomerSync', consumer: 'Claims Pilot' },
  { provider: 'CustomerSync', consumer: 'Partner Portal', supersededBy: 'x' },
  { provider: 'CustomerSync', consumer: 'Partner Portal' },
];
const questions = [{ provider: 'CustomerSync', consumer: 'Legacy Crm Sync' }, { provider: 'Ledger', consumer: 'Finance' }];

test('one entry per provider, names merged across cases case-insensitively', () => {
  const reg = buildRegistry(cases, assertions, questions);
  assert.deepEqual([...reg.keys()].sort(), ['billingapi', 'customersync', 'ledger']);
  const cs = reg.get('customersync');
  assert.deepEqual(cs.names, ['CustomerSync', 'customer-sync', '/v1/export']);
  assert.deepEqual(cs.cases, ['ENG-12', 'ENG-5']);
  assert.deepEqual(cs.consumers, ['Claims Pilot', 'Legacy Crm Sync', 'Partner Portal']);
  assert.deepEqual(reg.get('ledger').cases, []);
});

test('a scan searches every known name, the case’s own first', () => {
  const reg = buildRegistry(cases, assertions, questions);
  assert.deepEqual(knownNames(reg, 'CustomerSync', ['customer-sync']), ['CustomerSync', 'customer-sync', '/v1/export']);
  assert.deepEqual(knownNames(reg, 'NewThing', ['new-thing', 'New-Thing']), ['NewThing', 'new-thing']);
});

test('reasons read as plain language, never codes', () => {
  assert.match(reasonText('coarse_answer'), /didn't say which fields they use/);
  assert.equal(reasonText('version_out_of_scope'), 'it was about other versions');
  assert.equal(reasonText('something_new'), 'something new');
});
