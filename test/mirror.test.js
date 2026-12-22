import test from 'node:test';
import assert from 'node:assert/strict';
import { caseProp, questionProp, fromIssues } from '../src/lib/mirror.js';
import { providerSummary } from '../src/lib/mentions.js';

test('round trip: what the Jira side writes, the Confluence side reads back', () => {
  const issues = [
    { key: 'ENG-5', properties: { unwind: caseProp({ provider: 'CustomerSync', aliases: ['/v1/export'], ownerAccountId: 'secret' }) } },
    { key: 'ENG-8', properties: { unwind: questionProp(
      { provider: 'CustomerSync', consumer: 'Billing Recon', caseKey: 'ENG-5', version: 'v1', answeredAt: '2026-12-04' },
      { status: 'dependent', scope: { versions: ['v1'], environments: ['prod'], interfaces: ['customer_lookup'] }, confirmedAt: '2026-12-04', confirmedBy: 'acct-123' },
    ) } },
    { key: 'ENG-10', properties: { unwind: questionProp(
      { provider: 'CustomerSync', consumer: 'Partner Portal', caseKey: 'ENG-5', answeredAt: '2026-12-04' },
      { status: 'unsure', scope: {}, confirmedAt: '2026-12-04', supersededBy: 'x' },
    ) } },
    { key: 'ENG-16', properties: { unwind: questionProp({ provider: 'CustomerSync', consumer: 'Partner Portal', caseKey: 'ENG-12', version: 'v2' }, null) } },
    { key: 'ENG-1', properties: {} }, // no property: ignored
  ];
  const { cases, assertions, questions } = fromIssues(issues);
  assert.deepEqual(cases, [{ issueKey: 'ENG-5', provider: 'CustomerSync', aliases: ['/v1/export'] }]);
  assert.equal(questions.length, 3);
  assert.equal(assertions.length, 2);
  assert.ok(!JSON.stringify(issues).includes('acct-123') && !JSON.stringify(issues).includes('secret'), 'no account ids are mirrored');
  const s = providerSummary('CustomerSync', assertions, questions);
  assert.deepEqual(s.depend.map((x) => x.consumer), ['Billing Recon']);
  assert.deepEqual(s.unsure, []); // superseded
  assert.deepEqual(s.unanswered.map((x) => x.questionKey), ['ENG-16']);
});
