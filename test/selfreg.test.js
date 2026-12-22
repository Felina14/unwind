import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestFromComment, providerKey } from '../src/lib/selfreg.js';
import { buildRegistry } from '../src/lib/registry.js';
import { registrationsProp, fromIssues } from '../src/lib/mirror.js';
import { providerSummary } from '../src/lib/mentions.js';

const registry = buildRegistry([{ issueKey: 'ENG-5', provider: 'CustomerSync', aliases: ['/v1/export'] }], [], []);
const base = { registry, labels: [], projectName: 'Fraud Signals' };

test('a claim of current use on an ordinary issue suggests registering the team', () => {
  const s = suggestFromComment({ ...base, text: 'FYI our nightly scoring job calls /v1/export for the risk flags.' });
  assert.deepEqual(s.map((x) => [x.provider, x.consumer]), [['CustomerSync', 'Fraud Signals']]);
  assert.match(s[0].snippet, /nightly/);
  assert.equal(providerKey('Customer Sync'), 'customer-sync');
});

test('no suggestion for passing, historical or already-known mentions, or on Unwind issues', () => {
  assert.deepEqual(suggestFromComment({ ...base, text: 'Is CustomerSync documented anywhere?' }), []);
  assert.deepEqual(suggestFromComment({ ...base, text: 'We migrated off CustomerSync last year; no longer used.' }), []);
  assert.deepEqual(suggestFromComment({ ...base, text: 'Our nightly job depends on CustomerSync.', labels: ['unwind-question'] }), []);
  assert.deepEqual(suggestFromComment({ ...base, text: 'Our nightly job depends on CustomerSync.', projectName: 'CustomerSync' }), []);
  const known = [{ provider: 'customersync', consumer: 'fraud signals', status: 'dependent' }];
  assert.deepEqual(suggestFromComment({ ...base, text: 'Our nightly job depends on CustomerSync.', assertions: known }), []);
  assert.deepEqual(suggestFromComment({ ...base, registry: new Map(), text: 'Our nightly job depends on CustomerSync.' }), []);
});

test('a team label wins over the project name', () => {
  const s = suggestFromComment({ ...base, labels: ['team-billing-recon'], text: 'The monthly close depends on CustomerSync.' });
  assert.equal(s[0].consumer, 'Billing Recon');
});

test('registrations round-trip through the mirror and count as depends', () => {
  const a = { provider: 'CustomerSync', consumer: 'Fraud Signals', status: 'dependent', scope: { versions: ['v1'] }, confirmedAt: '2026-12-04', confirmedBy: 'acct-9', sourceKey: 'FRD-3' };
  const issues = [{ key: 'FRD-3', properties: { unwind: registrationsProp([a]) } }];
  assert.ok(!JSON.stringify(issues).includes('acct-9'), 'no account ids are mirrored');
  const m = fromIssues(issues);
  assert.equal(m.assertions.length, 1);
  assert.deepEqual(providerSummary('CustomerSync', m.assertions, []).depend.map((x) => [x.consumer, x.questionKey]), [['Fraud Signals', 'FRD-3']]);
});
