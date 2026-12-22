import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, attributeConsumer, groupCandidates, snippets, adfToText, stripHtml, mentionsAny, coverageText, usesOnlyText, isUnwindOwn, jiraScanJql } from '../src/lib/text.js';

test('classify current vs historical vs ambiguous', () => {
  assert.equal(classify("We're hitting the CustomerSync export endpoint monthly for reconciliation"), 'current');
  assert.equal(classify('We migrated off CustomerSync to CRM Hub in October; no longer used.'), 'historical');
  assert.equal(classify('Fix typo in CustomerSync onboarding doc'), 'ambiguous');
  assert.equal(classify('We used to call CustomerSync but still use its lookup monthly'), 'ambiguous');
});

test('consumer attribution: team label, then page prefix, then container', () => {
  assert.equal(attributeConsumer({ labels: ['foo', 'team-claims-pilot'] }), 'Claims Pilot');
  assert.equal(attributeConsumer({ title: 'Partner Portal – Integration spec' }), 'Partner Portal');
  assert.equal(attributeConsumer({ title: 'Notes', container: 'Billing' }), 'Billing');
});

test('grouping merges evidence per consumer and skips self-references', () => {
  const g = groupCandidates([
    { consumer: 'Claims Pilot', signal: 'historical', authorAccountId: 'a' },
    { consumer: 'claims pilot', signal: 'current' },
    { consumer: 'CustomerSync', signal: 'current' },
    { consumer: 'Legacy CRM Sync', signal: 'historical' },
  ], 'CustomerSync');
  assert.equal(g.length, 2);
  const cp = g.find((x) => x.consumer === 'Claims Pilot');
  assert.equal(cp.evidence.length, 2);
  assert.equal(cp.signal, 'current');
  assert.equal(cp.ownerAccountId, 'a');
  assert.equal(g.find((x) => x.consumer === 'Legacy CRM Sync').signal, 'historical');
});

test('snippets find aliases case-insensitively', () => {
  const s = snippets('Our job calls customer-sync /v1/export at 2am.', ['CustomerSync', 'customer-sync']);
  assert.equal(s.length, 1);
  assert.match(s[0], /customer-sync/);
});

test('ADF and highlight HTML flatten to text', () => {
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'world' }] }] };
  assert.equal(adfToText(adf).trim(), 'Hello world');
  assert.equal(stripHtml('@@@hl@@@CustomerSync@@@endhl@@@ &amp; <b>v1</b>'), 'CustomerSync & v1');
});

test('loose search hits without a literal alias are rejected', () => {
  const aliases = ['CustomerSync', 'customer-sync', '/v1/export'];
  assert.equal(mentionsAny('Partner Portal calls CustomerSync v1 on every login', aliases), true);
  assert.equal(mentionsAny('We call /V1/EXPORT nightly', aliases), true);
  assert.equal(mentionsAny('Welcome to your trial! Try advanced features for your customers', aliases), false);
});

test('coverage: Confluence missing from a Jira-only site reads as not installed, other failures stay failures', () => {
  assert.equal(coverageText({ source: 'confluence', ok: false, status: 404 }), 'Confluence not installed');
  assert.equal(coverageText({ source: 'confluence', ok: false, status: 403 }), 'confluence (could not read: 403)');
  assert.equal(coverageText({ source: 'jira', ok: false, status: 404 }), 'jira (could not read: 404)');
  assert.equal(coverageText({ source: 'jira', ok: true, scanned: 6 }), 'jira (6)');
  assert.equal(coverageText({ source: 'confluence', ok: true, scanned: 3, ignored: 1, truncated: true }), 'confluence (3+, truncated, 1 without a real mention)');
});

test('cleared-by-other-fields note names the fields the team gave', () => {
  assert.equal(usesOnlyText(['customer_lookup']), 'uses customer_lookup only');
  assert.equal(usesOnlyText(['a', 'b']), 'uses a, b only');
  assert.equal(usesOnlyText([]), 'depends on other interfaces only');
  assert.equal(usesOnlyText(['*']), 'depends on other interfaces only');
});

// The scan's per-issue path from evidence.js, without the network: skip Unwind's own issues, attribute, snippet.
const scanIssues = (issues, aliases, provider) => groupCandidates(issues.filter((i) => !isUnwindOwn(i.labels)).flatMap((i) => {
  const consumer = attributeConsumer({ labels: i.labels, title: i.summary, container: i.project });
  return snippets(`${i.summary}\n${i.text}`, aliases).map((text) => ({ consumer, text, signal: classify(text) }));
}), provider).map((c) => c.consumer).sort();

test('a re-scan after "Ask N teams" or a self-registration creates no new team', () => {
  const aliases = ['CustomerSync', 'export_status'];
  const before = [
    { key: 'SCRUM-5', summary: 'Nightly billing customer lookup', labels: ['team-billing-recon'], project: 'My PM Team', text: 'Billing calls CustomerSync /v1/export nightly.' },
    { key: 'SCRUM-6', summary: 'Move CRM sync to CRM Hub', labels: ['team-legacy-crm-sync'], project: 'My PM Team', text: 'We migrated off CustomerSync in October.' },
  ];
  const after = [...before,
    // The question "Ask 1 team" created: Unwind's wording names the API and has no team label.
    { key: 'SCRUM-24', summary: '[Unwind] Does Billing Recon depend on CustomerSync?', labels: ['unwind-question'], project: 'My PM Team', text: 'Rename export_status in CustomerSync v1. Please answer by 16 Dec.' },
    { key: 'SCRUM-9', summary: 'Rename export_status in CustomerSync v1', labels: ['unwind-change', 'breaking-change'], project: 'My PM Team', text: '' },
    // Jira's own sample issue, where Fraud Signals registered itself from a comment (the answer is in memory).
    { key: 'SCRUM-3', summary: 'Get ready for your team', labels: ['unwind-registered'], project: 'My PM Team', text: 'our nightly fraud scoring job calls CustomerSync /v1/export' },
  ];
  assert.deepEqual(scanIssues(after, aliases, 'CustomerSync'), scanIssues(before, aliases, 'CustomerSync'));
  assert.deepEqual(scanIssues(before, aliases, 'CustomerSync'), ['Billing Recon', 'Legacy Crm Sync']);
  // A real issue with no team label still falls back to its project, as the README describes.
  assert.deepEqual(scanIssues([{ summary: 'Payments job', labels: [], project: 'Payments', text: 'We call CustomerSync daily.' }], aliases, 'CustomerSync'), ['Payments']);
});

test('the scan search leaves out Unwind\'s own issues without dropping unlabelled ones', () => {
  const jql = jiraScanJql(['CustomerSync', 'customer "sync"'], 'SCRUM-9', ['SCRUM']);
  assert.equal(jql, '(text ~ "CustomerSync" OR text ~ "customer \\"sync\\"") AND key != SCRUM-9 AND project in (SCRUM)'
    + ' AND (labels is EMPTY OR labels not in (unwind-change, unwind-question, unwind-registered)) ORDER BY updated DESC');
  assert.equal(isUnwindOwn(['breaking-change']), false);
  assert.equal(isUnwindOwn(undefined), false);
});
