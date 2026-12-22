import test from 'node:test';
import assert from 'node:assert/strict';
import * as mod from '../src/lib/graphdoc.js';
const { buildProviderDocument, docIdFor, activeAnswers } = mod;

const A = (o) => ({ provider: 'CustomerSync', scope: { versions: ['v1'], environments: ['prod'], interfaces: ['*'] }, confirmedAt: '2026-12-05T10:00:00Z', caseKey: 'ENG-5', ...o });
const site = 'https://example.atlassian.net';
const now = new Date('2026-12-05T12:00:00Z');

test('no answers publishes nothing', () => {
  assert.equal(buildProviderDocument('CustomerSync', [], { site, now }), null);
  assert.equal(buildProviderDocument('CustomerSync', [A({ consumer: 'X', status: 'dependent', provider: 'Other' })], { site, now }), null);
});

test('document lists each team under its answer, with scope, and never claims approval', () => {
  const doc = buildProviderDocument('CustomerSync', [
    A({ id: '1', consumer: 'Claims Pilot', status: 'dependent', questionKey: 'ENG-9', scope: { versions: ['v1'], environments: ['prod'], interfaces: ['export_status', 'export_date'] } }),
    A({ id: '2', consumer: 'Legacy Crm Sync', status: 'not_dependent', questionKey: 'ENG-7' }),
  ], { site, now });
  const text = doc['atlassian:document'].content.text;
  assert.match(text, /still depend on it \(confirmed by their owners\):\n- Claims Pilot: versions v1; environments prod; fields export_status, export_date\. Confirmed 2026-12-05 \(ENG-9\)/);
  assert.match(text, /do not depend on it:\n- Legacy Crm Sync/);
  assert.match(text, /- Legacy Crm Sync: versions v1; environments prod; fields not given\./);
  assert.doesNotMatch(text, /fields \*/);
  assert.match(text, /silence is never consent/);
  assert.doesNotMatch(text, /safe to (change|delete)/i);
  assert.equal(doc.description, 'Owner answers recorded by Unwind: 1 depend on it · 1 do not.');
});

test('superseded answers are left out; a newer publish gets a higher sequence number', () => {
  const as = [
    A({ id: 'old', consumer: 'Partner Portal', status: 'unsure', supersededBy: 'new' }),
    A({ id: 'new', consumer: 'Partner Portal', status: 'dependent', confirmedAt: '2026-12-06T09:00:00Z', caseKey: 'ENG-6' }),
  ];
  assert.deepEqual(activeAnswers('customersync', as).map((a) => a.id), ['new']);
  const first = buildProviderDocument('CustomerSync', as, { site, now });
  const later = buildProviderDocument('CustomerSync', as, { site, now: new Date(now.getTime() + 1000) });
  assert.doesNotMatch(first['atlassian:document'].content.text, /not sure/);
  assert.equal(first.id, later.id);
  assert.ok(later.updateSequenceNumber > first.updateSequenceNumber);
  assert.equal(first.url, `${site}/browse/ENG-6`); // newest answer's case, when no record page is known
  const withPage = buildProviderDocument('CustomerSync', as, { site, now, recordUrl: `${site}/jira/apps/a/e/customersync` });
  assert.equal(withPage.url, `${site}/jira/apps/a/e/customersync`);
  assert.equal(withPage.displayName, 'CustomerSync: teams that still depend on it (Unwind)');
});

test('record page lists every provider with a current answer', () => {
  const { providersWithAnswers } = mod;
  assert.deepEqual(providersWithAnswers([
    A({ consumer: 'x', status: 'dependent' }), A({ provider: 'billingapi', consumer: 'y', status: 'unsure' }),
    A({ provider: 'Gone', consumer: 'z', status: 'dependent', supersededBy: 'q' }),
  ]), ['billingapi', 'CustomerSync']);
});

test('stable id, visible to the whole site', () => {
  assert.equal(docIdFor('Customer Sync v1!'), 'unwind-provider-customer-sync-v1');
  assert.equal(mod.recordSlug('Customer Sync v1!'), 'customer-sync-v1');
  const doc = buildProviderDocument('CustomerSync', [A({ consumer: 'B', status: 'dependent' })], { site, now });
  assert.deepEqual(doc.permissions, [{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }]);
});
