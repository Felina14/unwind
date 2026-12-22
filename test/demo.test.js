import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_LABEL, DEMO_EVIDENCE, DEMO_CHANGES, demoIssueType, demoFields, validProjectKey, demoCase, sortDemoProjects } from '../src/lib/demo.js';
import { classify } from '../src/lib/text.js';

test('demo story: four evidence issues, three with a comment, two change issues', () => {
  assert.equal(DEMO_EVIDENCE.length, 4);
  assert.equal(DEMO_EVIDENCE.flatMap((i) => i.comments).length, 3);
  assert.match(DEMO_CHANGES.retire.summary, /Retire CustomerSync v1/);
  assert.match(DEMO_CHANGES.rename.summary, /export_status/);
});

test('every demo issue carries the demo label, so a second run can find them', () => {
  for (const item of [...DEMO_EVIDENCE, DEMO_CHANGES.retire, DEMO_CHANGES.rename]) {
    const f = demoFields('KAN', '10001', item);
    assert.ok(f.labels.includes(DEMO_LABEL));
    assert.equal(f.project.key, 'KAN');
    assert.equal(f.issuetype.id, '10001');
    assert.equal(f.description.type, 'doc');
  }
  assert.deepEqual(demoFields('KAN', '1', { summary: 's', description: 'd', labels: [DEMO_LABEL] }).labels, [DEMO_LABEL]);
});

test('issue type: Task when the project has it, else the first standard type, never a subtask', () => {
  assert.equal(demoIssueType([{ id: '1', name: 'Story' }, { id: '2', name: 'Task' }]).id, '2');
  assert.equal(demoIssueType([{ id: '3', name: 'Sub-task', subtask: true }, { id: '4', name: 'Story' }]).id, '4');
  assert.equal(demoIssueType([{ id: '5', name: 'Subtask', subtask: true }]), null);
  assert.equal(demoIssueType(), null);
});

test('project keys are validated before they reach JQL', () => {
  assert.ok(validProjectKey('KAN'));
  assert.ok(validProjectKey('ENG2'));
  for (const bad of ['', 'kan', 'KAN" OR 1=1', 'K-AN', null, 'A'.repeat(30)]) assert.equal(validProjectKey(bad), false);
});

test('the rules classifier still finds the demo consumers in the demo comments', () => {
  assert.equal(classify(DEMO_EVIDENCE[1].comments[0]), 'current');
});

test('Load demo data sets up both changes, so nothing has to be typed', () => {
  const r = demoCase(DEMO_CHANGES.retire, 'KAN', 'acc-1');
  assert.deepEqual({ provider: r.provider, kind: r.kind, version: r.version, environment: r.environment, interfaces: r.interfaces },
    { provider: 'CustomerSync', kind: 'retire', version: 'v1', environment: 'prod', interfaces: [] });
  assert.equal(r.questionProject, 'KAN');
  assert.equal(r.ownerAccountId, 'acc-1');
  const b = demoCase(DEMO_CHANGES.rename, 'KAN', 'acc-1');
  assert.equal(b.kind, 'breaking');
  assert.deepEqual(b.interfaces, ['export_status']);
  b.interfaces.push('x');
  assert.deepEqual(DEMO_CHANGES.rename.setup.interfaces, ['export_status']); // a copy, not the shared array
});

test('the project picker puts Jira sample "(Example)" projects last, keeping name order', () => {
  const out = sortDemoProjects([
    { key: 'SAM1', name: '(Example) Billing System Dev' }, { key: 'KAN', name: 'My Software Team' }, { key: 'OPS', name: 'Ops' },
  ]);
  assert.deepEqual(out.map((p) => p.key), ['KAN', 'OPS', 'SAM1']);
  assert.deepEqual(sortDemoProjects([{ key: 'SAM1', name: '(Example) X' }]).map((p) => p.key), ['SAM1']);
});
