// @forge/resolver is CommonJS with only a default export. Under "type": "module" the bundler hands us
// the whole module object, so unwrap .default.
import ResolverModule from '@forge/resolver';
import { asUser, asApp, route } from '@forge/api';

const Resolver = ResolverModule.default ?? ResolverModule;
import { scan } from './lib/evidence.js';
import { decide, mayAnswer, mayChangeAnswer, openQuestionsFor, doneTransition } from './lib/rules.js';
import * as L from './lib/ledger.js';
import * as TWG from './lib/twg.js';
import { providersWithAnswers, recordLines, recordSlug, recordTitle } from './lib/graphdoc.js';
import { buildRegistry, knownNames, reasonText } from './lib/registry.js';
import { findProviders, providerSummary, mentionStatus, caseStatus, questionStatus, NO_MENTION_STATUS } from './lib/mentions.js';
import { adfToText, stripHtml, usesOnlyText } from './lib/text.js';
import { PROP_KEY, MIRROR_JQL, caseProp, questionProp, registrationsProp, fromIssues } from './lib/mirror.js';
import { suggestFromComment, providerKey, REG_LABEL } from './lib/selfreg.js';
import { changeFromCase, buildDashboard, buildApiDetail } from './lib/dashboard.js';
import { siteUrl } from './lib/evidence.js';
import { assessReply } from './lib/assess.js';
import { DEMO_LABEL, DEMO_EVIDENCE, DEMO_CHANGES, adf, validProjectKey, demoIssueType, demoFields, demoCase, sortDemoProjects } from './lib/demo.js';

export const onConnectionChange = TWG.onConnectionChange;

const splitList = (s) => (Array.isArray(s) ? s : String(s || '').split(',')).map((x) => x.trim()).filter(Boolean);

// A question may be answered (or passed on) only by its current Jira assignee; unassigned questions are open to
// anyone. Read as the app so a viewer without "browse users" still gets the check. Only the assignee's display
// name reaches the browser, never an account id.
async function questionAccess(qKey, viewer, answeredBy = null) {
  const res = await asApp().requestJira(route`/rest/api/3/issue/${qKey}?fields=assignee`);
  if (!res.ok) throw new Error(`Couldn't read the assignee of ${qKey} (${res.status})`);
  const a = (await res.json()).fields?.assignee || null;
  const assigneeId = a?.accountId || null;
  return { canAnswer: mayAnswer(assigneeId, viewer), canChange: mayChangeAnswer(assigneeId, viewer, answeredBy), assignee: a?.displayName || null };
}

// Everything the answer form needs: the question, the saved answer (if any), who may answer or change it, and
// the field names Unwind already knows for this provider (for the "Typo?" hint). No account ids reach the browser.
async function questionState(question, viewer) {
  const [assertions, cases, questions] = await Promise.all([L.listAssertions(), L.listCases(), L.listQuestions()]);
  const p = String(question.provider).toLowerCase();
  const current = question.assertionId ? assertions.find((x) => x.id === question.assertionId) : null;
  const known = new Set();
  for (const c of cases) if (String(c.provider).toLowerCase() === p) splitList(c.interfaces).forEach((f) => known.add(f));
  for (const q of questions) if (String(q.provider).toLowerCase() === p) (q.interfaces || []).forEach((f) => known.add(f));
  for (const a of assertions) if (String(a.provider).toLowerCase() === p && !a.supersededBy) (a.scope?.interfaces || []).forEach((f) => known.add(f));
  known.delete('*');
  const answer = current ? { status: current.status, scope: current.scope || {}, note: current.note || '', confirmedAt: current.confirmedAt } : null;
  return { mode: 'question', question, answer, knownFields: [...known], access: await questionAccess(question.questionKey, viewer, current?.confirmedBy || null) };
}


// After a real answer, move the question task to a status in Jira's "done" category, as the person answering,
// so their workflow permissions apply. Never throws: when there is no such transition, or Jira refuses it, the
// task stays as it is and the panel says why. An answer is never lost because of this.
async function closeQuestionTask(qKey) {
  const at = new Date().toISOString();
  try {
    const res = await asUser().requestJira(route`/rest/api/3/issue/${qKey}?fields=status`, { headers: { Accept: 'application/json' } });
    const status = res.ok ? (await res.json()).fields?.status : null;
    if (status?.statusCategory?.key === 'done') return { state: 'done', status: status.name, at };
    const tr = await asUser().requestJira(route`/rest/api/3/issue/${qKey}/transitions`, { headers: { Accept: 'application/json' } });
    const t = tr.ok ? doneTransition((await tr.json()).transitions) : null;
    if (!t) return { state: 'left', status: status?.name || null, reason: tr.ok ? "its workflow has no move to a done status that you can make" : `Jira didn't list its transitions (${tr.status})`, at };
    const mv = await asUser().requestJira(route`/rest/api/3/issue/${qKey}/transitions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: t.id } }),
    });
    if (mv.ok) return { state: 'done', status: t.to?.name || t.name, at };
    const err = await mv.json().catch(() => ({}));
    const why = [...(err.errorMessages || []), ...Object.values(err.errors || {})][0];
    return { state: 'left', status: status?.name || null, reason: `Jira refused the move to ${t.to?.name || t.name} (${mv.status}${why ? `: ${why}` : ''})`, at };
  } catch (e) {
    console.warn('[unwind] closeQuestionTask', qKey, e?.message);
    return { state: 'left', status: null, reason: "Unwind couldn't reach Jira to move it", at };
  }
}

async function buildState(issueKey, accountId) {
  const question = await L.getQuestion(issueKey);
  if (question) return questionState(question, accountId);

  const c = await L.getCase(issueKey);
  if (!c) return { mode: 'setup' };
  const [scanResult, assertions, questions, connection, publication] = await Promise.all([
    L.getScan(issueKey, accountId), L.listAssertions(), L.listQuestions(), TWG.getConnection(), TWG.getPublication(c.provider),
  ]);
  // Includes another change's open question to the same team about this API: never ask a team twice.
  const pending = openQuestionsFor(changeFromCase(c), issueKey, questions);
  const dismissed = new Map((await L.getDismissed(issueKey, c.provider)).map((d) => [d.key, d]));
  const all = scanResult?.candidates || [];
  const candidates = all.filter((x) => !dismissed.has(x.consumer.toLowerCase()));
  // Shown so a hidden team is never silently gone: "Hidden as not relevant … Show again".
  const decision = decide(changeFromCase(c), candidates, assertions, pending);
  const listed = new Set(decision.rows.map((r) => r.consumer.toLowerCase())); // answered or asked: never hidden
  const hidden = all.filter((x) => dismissed.has(x.consumer.toLowerCase()) && !listed.has(x.consumer.toLowerCase()))
    .map((x) => ({ consumer: x.consumer, caseKey: dismissed.get(x.consumer.toLowerCase()).caseKey }));
  // Where a reused answer came from: a question issue, or a team registering itself from a comment.
  const byId = new Map(assertions.map((a) => [a.id, a]));
  const origin = (b) => {
    const a = b && byId.get(b.assertionId);
    if (!a) return {};
    // rules.js marks "cleared because they use other fields" with a fixed note; name the fields they gave instead.
    const note = b.note === 'depends on other interfaces only' ? usesOnlyText(a.scope?.interfaces) : b.note;
    return { questionKey: a.questionKey || null, sourceKey: a.sourceKey || null, thisCase: a.caseKey === issueKey, scope: a.scope || {}, status: a.status, ...(note ? { note } : {}) };
  };
  decision.rows = decision.rows.map((r) => ({ ...r, basis: r.basis ? { ...r.basis, ...origin(r.basis) } : r.basis, skipped: r.skipped.map((x) => ({ ...x, text: reasonText(x.reason) })) }));
  // "From memory" means an answer from another change (or a self-registration); this change's own answers aren't memory.
  decision.summary = { ...decision.summary, fromMemory: decision.rows.filter((r) => r.basis && !r.basis.thisCase).length };
  return { mode: 'case', case: c, scan: scanResult, decision, pending, hidden, graph: { connected: !!connection?.connectionId, publication } };
}

// ---------------------------------------------------------------- UI resolvers
const resolver = new Resolver();

resolver.define('getState', async ({ context }) => buildState(context.extension.issue.key, context.accountId));

resolver.define('saveCase', async ({ payload, context }) => {
  const key = context.extension.issue.key;
  await L.saveCase(key, {
    provider: payload.provider.trim(),
    aliases: splitList(payload.aliases),
    kind: payload.kind === 'breaking' ? 'breaking' : 'retire',
    version: payload.version?.trim() || null,
    environment: payload.environment?.trim() || null,
    interfaces: splitList(payload.interfaces),
    projects: splitList(payload.projects),
    spaceKeys: splitList(payload.spaceKeys),
    questionProject: payload.questionProject?.trim() || context.extension.project.key,
    ownerAccountId: context.accountId,
  });
  await syncMirror();
  return buildState(key, context.accountId);
});

resolver.define('runScan', async ({ context }) => {
  const key = context.extension.issue.key;
  const c = await L.getCase(key);
  // Search every name this provider is known by, from all cases and answers, not only this case's.
  const [cases, assertions, questions] = await Promise.all([L.listCases(), L.listAssertions(), L.listQuestions()]);
  const names = knownNames(buildRegistry(cases, assertions, questions), c.provider, c.aliases);
  const result = await scan({ provider: c.provider, aliases: names.slice(1), excludeKey: key, projects: c.projects, spaceKeys: c.spaceKeys });
  await L.saveScan(key, context.accountId, result); // this user's view only; dismissals live on the case
  return buildState(key, context.accountId);
});

resolver.define('dismissCandidate', async ({ payload, context }) => {
  const key = context.extension.issue.key;
  const c = await L.getCase(key);
  await L.dismiss(key, c.provider, payload.consumer, context.accountId);
  return buildState(key, context.accountId);
});

resolver.define('restoreCandidate', async ({ payload, context }) => {
  const key = context.extension.issue.key;
  const c = await L.getCase(key);
  await L.restore(key, c.provider, payload.consumer);
  return buildState(key, context.accountId);
});

// Creates one Jira question per consumer that still needs one. Idempotent:
// consumers with an open question are skipped.
// "Ask N teams": one Jira task per team with no usable answer. Shared by the panel and the ask-owners tool, so both
// use the same guards: only "ask" rows (a team already waiting on any change about this API is never asked twice),
// and a per-team claim so two clicks can't create two tasks.
async function askTeams(key, accountId, payload = {}) {
  const state = await buildState(key, accountId);
  const c = state.case;
  const toAsk = state.decision.rows.filter((r) => r.outcome === 'ask' && (!payload?.only || payload.only.includes(r.consumer)));
  const days = Number(payload?.deadlineDays || 5);
  const due = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  const created = [];

  for (const row of toAsk) {
    if (!(await L.claimQuestion(key, row.consumer))) { created.push({ consumer: row.consumer, skipped: 'already being asked' }); continue; }
    const cand = (state.scan?.candidates || []).find((x) => x.consumer === row.consumer);
    const ev = (cand?.evidence || []).slice(0, 3);
    const what = c.kind === 'retire'
      ? `retire ${c.provider}${c.version ? ' ' + c.version : ''}`
      : `change ${splitList(c.interfaces).join(', ') || 'interfaces'} on ${c.provider}${c.version ? ' ' + c.version : ''}`;
    const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
    const description = {
      type: 'doc', version: 1,
      content: [
        para(`${key} proposes to ${what}. Unwind found evidence that ${row.consumer} may depend on it.`),
        ...ev.map((e) => ({ type: 'paragraph', content: [
          { type: 'text', text: `“${e.text}” — ` },
          { type: 'text', text: e.title || e.url, marks: [{ type: 'link', attrs: { href: e.url } }] },
        ] })),
        para('Please answer in the "Who depends on this?" panel on this issue: we depend on it / we don\'t / not sure / not me. If you don\'t see the panel, click the apps button under the issue title and choose "Who depends on this?".'),
        para('Your answer is saved with the versions, environments and fields you give, and reused for later changes only when it still applies. No answer is treated as unknown, never as a yes.'),
      ],
    };
    const fields = {
      project: { key: c.questionProject },
      summary: `[Unwind] Does ${row.consumer} depend on ${c.provider}?`,
      issuetype: { name: 'Task' },
      labels: ['unwind-question'],
      duedate: due,
      description,
    };
    if (cand?.ownerAccountId) fields.assignee = { accountId: cand.ownerAccountId };

    const res = await asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    if (!res.ok) {
      await L.releaseQuestion(key, row.consumer);
      created.push({ consumer: row.consumer, error: `${res.status} ${(await res.text()).slice(0, 200)}` });
      continue;
    }
    const issue = await res.json();
    await L.saveQuestion(issue.key, {
      questionKey: issue.key, caseKey: key, consumer: row.consumer, provider: c.provider,
      version: c.version, interfaces: splitList(c.interfaces), askedAt: new Date().toISOString(), due,
    });
    // Link the question to the case so the trail is visible in plain Jira too.
    await asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: issue.key }, outwardIssue: { key } }),
    });
    created.push({ consumer: row.consumer, questionKey: issue.key });
  }
  if (created.some((x) => x.questionKey)) await syncMirror();
  return { created, state: await buildState(key, accountId) };
}

resolver.define('sendQuestions', async ({ payload, context }) => askTeams(context.extension.issue.key, context.accountId, payload));

// The consumer's owner answers on the question issue. The signed-in user is the
// one recorded as confirming: answers are authenticated, not typed-in names.
resolver.define('answerQuestion', async ({ payload, context }) => {
  const qKey = context.extension.issue.key;
  const q = await L.getQuestion(qKey);
  if (!q) return buildState(qKey, context.accountId);
  // "Change my answer": a new answer that supersedes the saved one (kept as history), never an edit in place.
  const changing = !!q.answeredAt;
  if (changing && (!payload.change || payload.status === 'delegate')) return buildState(qKey, context.accountId);
  const previous = changing && q.assertionId ? (await L.listAssertions()).find((x) => x.id === q.assertionId) : null;
  // Server-side check: the form hides the buttons for others, but the assignee may have changed since it loaded.
  const access = await questionAccess(qKey, context.accountId, previous?.confirmedBy || null);
  if (changing ? !access.canChange : !access.canAnswer) {
    console.warn('[unwind] answerQuestion refused: viewer may not', changing ? 'change' : 'answer', qKey);
    return { ...(await buildState(qKey, context.accountId)), refused: true };
  }

  if (payload.status === 'delegate') {
    await asUser().requestJira(route`/rest/api/3/issue/${qKey}/assignee`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: payload.delegateTo }),
    });
    await L.saveQuestion(qKey, { ...q, delegatedTo: payload.delegateTo, delegatedAt: new Date().toISOString() });
    return buildState(qKey, context.accountId);
  }

  const assertion = await L.addAssertion({
    provider: q.provider,
    consumer: q.consumer,
    status: payload.status, // dependent | not_dependent | unsure
    scope: {
      versions: splitList(payload.versions || q.version || '*'),
      environments: splitList(payload.environments || '*'),
      interfaces: splitList(payload.interfaces || '*'),
    },
    note: payload.note || '',
    validUntil: payload.validUntil || null,
    confirmedBy: context.accountId,
    questionKey: qKey,
    caseKey: q.caseKey,
    ...(previous ? { replaces: previous.id } : {}),
  });
  await L.saveQuestion(qKey, { ...q, answeredAt: assertion.confirmedAt, assertionId: assertion.id, ...(previous ? { changedAt: assertion.confirmedAt } : {}) });
  // Only a real answer closes the task (passing it on returned above). A changed answer leaves a Done task Done.
  const task = await closeQuestionTask(qKey);
  await L.saveQuestion(qKey, { ...(await L.getQuestion(qKey)), task });
  await TWG.publishProvider(q.provider); // never throws; the outcome shows on the case
  await syncMirror(); // never throws
  return buildState(qKey, context.accountId);
});

// Republish the provider's Teamwork Graph document from current answers (also backfills answers
// saved before the connector existed), then report Rovo's index status for it.
resolver.define('publishGraph', async ({ context }) => {
  const key = context.extension.issue.key;
  const c = await L.getCase(key);
  if (c) await TWG.publishProvider(c.provider);
  await syncMirror(); // also backfills the mirror for answers saved before it existed
  return buildState(key, context.accountId);
});

resolver.define('graphStatus', async ({ context }) => {
  const c = await L.getCase(context.extension.issue.key);
  return c ? TWG.indexStatus(c.provider) : { status: 'NO_CASE' };
});

// The record page (jira:globalPage): every provider's current answers, in the same text Rovo indexes.
resolver.define('getRecords', async () => {
  const assertions = await L.listAssertions();
  return providersWithAnswers(assertions).map((provider) => {
    const rec = recordLines(provider, assertions);
    return { provider, slug: recordSlug(provider), title: recordTitle(provider), lines: rec.lines, counts: rec.counts };
  });
});

// ---------------------------------------------------------------- dashboard (Custom UI global page)
// Every number comes from src/lib/dashboard.js over the stored cases, answers and questions. People are shown
// by display name (read from Jira as the viewer); account ids stay on the server.
async function ledgerData() {
  const [cases, assertions, questions] = await Promise.all([L.listCases(), L.listAssertions(), L.listQuestions()]);
  return { cases, assertions, questions, now: new Date() };
}

// accountId → display name, as the viewer. Unknown or unreadable users stay unnamed.
async function displayNames(accountIds) {
  const ids = [...new Set(accountIds.filter(Boolean))].slice(0, 50);
  if (!ids.length) return {};
  const qs = new URLSearchParams({ maxResults: '50' });
  for (const id of ids) qs.append('accountId', id);
  try {
    const res = await asUser().requestJira(route`/rest/api/3/user/bulk?${qs}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return {};
    const data = await res.json();
    return Object.fromEntries((data.values || []).map((u) => [u.accountId, u.displayName]));
  } catch { return {}; }
}

// Question issue → its current assignee's name, as the viewer (questions the viewer can't open get none).
async function assignees(keys) {
  if (!keys.length) return {};
  try {
    const res = await asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql: `key in (${keys.slice(0, 100).join(',')})`, fields: ['assignee'], maxResults: 100 }),
    });
    if (!res.ok) return {};
    const data = await res.json();
    return Object.fromEntries((data.issues || []).map((i) => [i.key, i.fields?.assignee?.displayName || null]));
  } catch { return {}; }
}

// ---------------------------------------------------------------- demo data (dashboard empty state)
// Jira only, as the signed-in user, with the scopes the app already has (write:jira-work). Confluence pages would
// need a write scope Unwind doesn't ask for, so the button makes none.
async function jiraJson(path, init) {
  const res = await asUser().requestJira(path, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, ...init });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}
const jiraError = (r) => [...(r.body?.errorMessages || []), ...Object.values(r.body?.errors || {})][0] || `Jira returned ${r.status}`;

resolver.define('listDemoProjects', async () => {
  const r = await jiraJson(route`/rest/api/3/project/search?maxResults=50&orderBy=name&action=create`);
  if (!r.ok) return { ok: false, error: jiraError(r) };
  return { ok: true, projects: sortDemoProjects((r.body.values || []).map((p) => ({ key: p.key, name: p.name }))) };
});

// Runs once per project: if demo issues already exist there, it creates nothing and returns them.
resolver.define('loadDemoData', async ({ payload, context }) => {
  const projectKey = payload?.projectKey;
  if (!validProjectKey(projectKey)) return { ok: false, error: 'Choose a Jira project.' };
  const found = await jiraJson(route`/rest/api/3/search/jql`, {
    method: 'POST', body: JSON.stringify({ jql: `project = "${projectKey}" AND labels = "${DEMO_LABEL}" ORDER BY created ASC`, fields: ['summary'], maxResults: 20 }),
  });
  if (!found.ok) return { ok: false, error: jiraError(found) };
  const pick = (issues, summary) => issues.find((i) => i.fields?.summary === summary)?.key || null;
  // Saves the review setup on both change issues unless they already have one (a judge's own edits are kept).
  const setUp = async (keys) => {
    let saved = 0;
    for (const [k, item] of [[keys.retire, DEMO_CHANGES.retire], [keys.rename, DEMO_CHANGES.rename]]) {
      if (k && !(await L.getCase(k))) { await L.saveCase(k, demoCase(item, projectKey, context.accountId)); saved++; }
    }
    if (saved) await syncMirror();
  };
  if ((found.body.issues || []).length) {
    const issues = found.body.issues;
    const keys = { retire: pick(issues, DEMO_CHANGES.retire.summary), rename: pick(issues, DEMO_CHANGES.rename.summary) };
    await setUp(keys);
    return { ok: true, created: false, projectKey, ...keys };
  }
  const project = await jiraJson(route`/rest/api/3/project/${projectKey}`);
  if (!project.ok) return { ok: false, error: jiraError(project) };
  const type = demoIssueType(project.body.issueTypes);
  if (!type) return { ok: false, error: `Project ${projectKey} has no issue type Unwind can use.` };
  const create = async (item) => {
    const r = await jiraJson(route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields: demoFields(projectKey, type.id, item) }) });
    if (!r.ok) throw new Error(`Couldn't create "${item.summary}": ${jiraError(r)}`);
    for (const c of item.comments || []) {
      const cr = await jiraJson(route`/rest/api/3/issue/${r.body.key}/comment`, { method: 'POST', body: JSON.stringify({ body: adf(c) }) });
      if (!cr.ok) throw new Error(`Couldn't comment on ${r.body.key}: ${jiraError(cr)}`);
    }
    return r.body.key;
  };
  try {
    for (const item of DEMO_EVIDENCE) await create(item);
    const retire = await create(DEMO_CHANGES.retire);
    const rename = await create(DEMO_CHANGES.rename);
    await setUp({ retire, rename });
    return { ok: true, created: true, projectKey, retire, rename };
  } catch (e) {
    console.warn('[unwind] loadDemoData', e?.message);
    return { ok: false, error: e.message };
  }
});

resolver.define('getDashboard', async () => {
  const data = await ledgerData();
  const d = buildDashboard(data);
  const [who, pubs] = await Promise.all([
    assignees(d.waiting.map((w) => w.questionKey)),
    Promise.all(d.apis.map((a) => TWG.getPublication(a.provider))),
  ]);
  d.waiting = d.waiting.map((w) => ({ ...w, assignee: who[w.questionKey] || null }));
  d.apis = d.apis.map((a, i) => ({ ...a, publishedAt: pubs[i]?.ok ? pubs[i].at : null }));
  return d;
});

resolver.define('getApiDetail', async ({ payload }) => {
  const data = await ledgerData();
  const d = buildApiDetail(String(payload?.slug || ''), data);
  if (!d) return null;
  const cells = d.teams.flatMap((t) => Object.values(t.cells));
  const [names, pub, connection] = await Promise.all([
    displayNames(cells.map((c) => c.confirmedBy)), TWG.getPublication(d.provider), TWG.getConnection(),
  ]);
  for (const t of d.teams) {
    for (const c of Object.values(t.cells)) { c.confirmedByName = names[c.confirmedBy] || null; delete c.confirmedBy; }
  }
  d.publication = { connected: !!connection?.connectionId, ok: !!pub?.ok, at: pub?.at || null, error: pub?.ok ? null : pub?.error || null };
  return d;
});

// ---------------------------------------------------------------- everyday use: issue context
// Shown on every issue (jira:issueContext). Cheap: KVS reads plus one issue read and a string match against
// the provider registry. No model call on view.
// As the user when there is one; the status function may run without a user, and then reads as the app.
// Either way only provider names and answer counts leave contextInfo, never the issue's text.
async function getJson(path) {
  let res;
  try { res = await asUser().requestJira(path, { headers: { Accept: 'application/json' } }); } catch { res = null; }
  if (!res?.ok) res = await asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  return res.ok ? res.json() : null;
}

// Summary, description and the 20 newest comments (where "we call that endpoint" usually lives).
async function readIssueText(issueKey) {
  const [issue, comments] = await Promise.all([
    getJson(route`/rest/api/3/issue/${issueKey}?fields=summary,description`),
    getJson(route`/rest/api/3/issue/${issueKey}/comment?maxResults=20&orderBy=-created`),
  ]);
  const f = issue?.fields || {};
  return [f.summary || '', adfToText(f.description), ...(comments?.comments || []).map((c) => adfToText(c.body))].join('\n');
}

async function contextInfo(issueKey, viewer) {
  const question = await L.getQuestion(issueKey);
  if (question) return { ...(await questionState(question, viewer)), status: questionStatus(question) };

  const [c, assertions, questions] = await Promise.all([L.getCase(issueKey), L.listAssertions(), L.listQuestions()]);
  if (c) {
    const change = changeFromCase(c);
    return { mode: 'case', case: c, status: caseStatus(change, assertions, openQuestionsFor(change, issueKey, questions)) };
  }

  const [info, suggestions] = await Promise.all([
    mentionsIn(() => readIssueText(issueKey), assertions, questions),
    L.suggestionsFor(issueKey),
  ]);
  const open = suggestions.filter((x) => x.status === 'open');
  if (!open.length) return info;
  // Only the comment's author may register; nobody else sees the author's account id.
  info.suggestions = open.map(({ author, ...x }) => ({ ...x, mine: !!viewer && author === viewer }));
  if (info.mode === 'none') { info.mode = 'mentions'; info.providers = []; }
  info.status = { type: 'lozenge', value: { label: `Register ${open[0].consumer}?`.slice(0, 255), type: 'new' } };
  return info;
}

// Known providers mentioned in some text (an issue or a page), with what the memory says about each.
async function mentionsIn(readText, assertions, questions) {
  const registry = buildRegistry(await L.listCases(), assertions, questions);
  if (!registry.size) return { mode: 'none', status: NO_MENTION_STATUS };
  const found = findProviders(registry, await readText());
  if (!found.length) return { mode: 'none', status: NO_MENTION_STATUS };
  const providers = found.map((f) => ({ ...providerSummary(f.provider, assertions, questions), mentions: f.count }));
  return { mode: 'mentions', providers, status: mentionStatus(providers[0], providers.length - 1, CONTEXT_LABEL_MAX) };
}
const CONTEXT_LABEL_MAX = 28;

async function withRecordsUrl(info) {
  if (info.mode === 'mentions') {
    const rec = TWG.recordUrl(await siteUrl(), '');
    info.recordsUrl = rec ? rec.replace(/\/$/, '') : null; // the record page; the view adds the provider slug
  }
  return info;
}

// ---------------------------------------------------------------- everyday use: Confluence byline
// Title and body (storage format, tags stripped) of a page. v2 pages API (scope read:page:confluence).
// As the user when they have granted Unwind access in Confluence; the byline title has no screen to ask for
// that consent, so it falls back to the app. Only provider names and counts leave pageInfo, never the text.
async function readPageText(contentId) {
  const path = route`/wiki/api/v2/pages/${contentId}?body-format=storage`;
  let res;
  try { res = await asUser().requestConfluence(path, { headers: { Accept: 'application/json' } }); } catch { res = null; }
  if (!res?.ok) res = await asApp().requestConfluence(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) { console.error('[unwind] page read failed', JSON.stringify({ contentId, status: res.status, body: (await res.text()).slice(0, 200) })); return ''; }
  const page = await res.json();
  return `${page.title || ''}\n${stripHtml(page.body?.storage?.value || '')}`;
}

// The Confluence installation has its own (empty) storage, so it reads Unwind's memory from the mirror on
// Unwind's Jira issues, as the viewer (src/lib/mirror.js).
async function readMirror() {
  const issues = [];
  let nextPageToken;
  for (let page = 0; page < 5; page++) {
    const res = await asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql: MIRROR_JQL, fields: ['labels'], properties: [PROP_KEY], maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    if (!res.ok) { console.error('[unwind] mirror read failed', res.status); break; }
    const data = await res.json();
    issues.push(...(data.issues || []));
    nextPageToken = data.nextPageToken;
    if (!nextPageToken) break;
  }
  return fromIssues(issues);
}

async function pageInfo(contentId) {
  const m = await readMirror();
  const registry = buildRegistry(m.cases, m.assertions, m.questions);
  if (!registry.size) return { mode: 'none', status: NO_MENTION_STATUS };
  const found = findProviders(registry, await readPageText(contentId));
  if (!found.length) return { mode: 'none', status: NO_MENTION_STATUS };
  const providers = found.map((f) => ({ ...providerSummary(f.provider, m.assertions, m.questions), mentions: f.count }));
  return { mode: 'mentions', providers, status: mentionStatus(providers[0], providers.length - 1) };
}

// Jira side: rewrite the mirror on every case and question issue from the ledger. Run after anything that
// changes cases, questions or answers (an answer can supersede an older one on another issue). Never throws.
async function syncMirror() {
  try {
    const [cases, questions, assertions] = await Promise.all([L.listCases(), L.listQuestions(), L.listAssertions()]);
    const byId = new Map(assertions.map((a) => [a.id, a]));
    const writes = [
      ...cases.map((c) => [c.issueKey, caseProp(c)]),
      ...questions.map((q) => [q.questionKey, questionProp(q, q.assertionId ? byId.get(q.assertionId) : null)]),
    ];
    const regs = new Map();
    for (const a of assertions.filter((x) => x.sourceKey)) regs.set(a.sourceKey, [...(regs.get(a.sourceKey) || []), a]);
    for (const [key, list] of regs) writes.push([key, registrationsProp(list)]);
    const results = await Promise.all(writes.map(([key, value]) => asApp().requestJira(route`/rest/api/3/issue/${key}/properties/${PROP_KEY}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    }).then((r) => (r.ok ? null : `${key} ${r.status}`)).catch((e) => `${key} ${e?.message}`)));
    const failed = results.filter(Boolean);
    if (failed.length) console.error('[unwind] mirror write failed', JSON.stringify(failed));
  } catch (e) {
    console.error('[unwind] mirror sync error', e?.message);
  }
}

resolver.define('getPageContext', async ({ context }) => withRecordsUrl(await pageInfo(context.extension.content.id)));

resolver.define('getContext', async ({ context }) => withRecordsUrl(await contextInfo(context.extension.issue.key, context.accountId)));

// ---------------------------------------------------------------- self-registration (build step 5)
// The comment's author confirms that their team uses the API. Saved like an owner's answer (authenticated as
// the signed-in user, with a scope), so a later change reuses it under the same rules. Unwind adds the label
// unwind-registered so the Confluence side can find the answer through the mirror; it never comments.
resolver.define('registerConsumer', async ({ payload, context }) => {
  const issueKey = context.extension.issue.key;
  const pk = providerKey(payload.provider);
  const sug = await L.getSuggestion(issueKey, pk);
  if (!sug || sug.status !== 'open') throw new Error('This suggestion is no longer open.');
  if (sug.author !== context.accountId) throw new Error("Only the person who wrote the comment can register their team.");
  const consumer = String(payload.consumer || sug.consumer).trim().slice(0, 80);
  if (!consumer) throw new Error('Enter the team name.');
  const assertion = await L.addAssertion({
    provider: sug.provider,
    consumer,
    status: 'dependent',
    scope: {
      versions: splitList(payload.versions || '*'),
      environments: splitList(payload.environments || '*'),
      interfaces: splitList(payload.interfaces || '*'),
    },
    note: payload.note || `Registered from a comment on ${issueKey}`,
    validUntil: null,
    confirmedBy: context.accountId,
    sourceKey: issueKey,
  });
  await L.saveSuggestion(issueKey, pk, { ...sug, consumer, status: 'registered', assertionId: assertion.id, at: assertion.confirmedAt });
  const res = await asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ update: { labels: [{ add: REG_LABEL }] } }),
  });
  if (!res.ok) console.error('[unwind] registration label failed', issueKey, res.status);
  await TWG.publishProvider(sug.provider); // never throws
  await syncMirror(); // never throws
  return withRecordsUrl(await contextInfo(issueKey, context.accountId));
});

resolver.define('dismissSuggestion', async ({ payload, context }) => {
  const issueKey = context.extension.issue.key;
  const pk = providerKey(payload.provider);
  const sug = await L.getSuggestion(issueKey, pk);
  if (sug?.status === 'open') await L.saveSuggestion(issueKey, pk, { ...sug, status: 'dismissed', by: context.accountId, at: new Date().toISOString() });
  return withRecordsUrl(await contextInfo(issueKey, context.accountId));
});

// avi:jira:commented:issue. Runs as the app, without a user, on every comment on the site, so it stays cheap:
// KVS reads and two Jira reads, rules only, no model call. It only stores a suggestion for the issue context.
export async function onComment(event) {
  try {
    const issueKey = event?.issue?.key;
    const commentId = event?.comment?.id;
    if (!issueKey || !commentId) return;
    const [cases, assertions, questions] = await Promise.all([L.listCases(), L.listAssertions(), L.listQuestions()]);
    const registry = buildRegistry(cases, assertions, questions);
    if (!registry.size) return;
    const [comment, issue] = await Promise.all([
      asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`).then((r) => (r.ok ? r.json() : null)),
      asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=labels,project`).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (!comment || !issue) return;
    const found = suggestFromComment({
      registry, text: adfToText(comment.body), labels: issue.fields?.labels || [],
      projectName: issue.fields?.project?.name || '', assertions,
    });
    for (const f of found) {
      const pk = providerKey(f.provider);
      const prev = await L.getSuggestion(issueKey, pk);
      if (prev && prev.status !== 'open') continue; // registered or dismissed: don't ask again on this issue
      await L.saveSuggestion(issueKey, pk, { ...f, issueKey, commentId, author: comment.author?.accountId || event.comment?.author?.accountId, createdAt: new Date().toISOString(), status: 'open' });
      console.log('[unwind] registration suggested', JSON.stringify({ issueKey, provider: f.provider, consumer: f.consumer }));
    }
  } catch (e) {
    console.error('[unwind] onComment failed', e?.message);
  }
}

export const handler = resolver.getDefinitions();

// jira:issueContext dynamicProperties: Jira calls this while the panel is collapsed and shows `status`.
export async function contextStatus(payload) {
  const issueKey = payload?.extension?.issue?.key || payload?.context?.extension?.issue?.key;
  if (!issueKey) {
    console.error('[unwind] contextStatus: no issue key', JSON.stringify(Object.keys(payload || {})));
    return { status: NO_MENTION_STATUS };
  }
  try {
    return { status: (await contextInfo(issueKey)).status };
  } catch (e) {
    console.error('[unwind] contextStatus failed', issueKey, e?.message);
    return { status: { type: 'lozenge', value: { label: 'Status unavailable', type: 'default' } } };
  }
}

// ---------------------------------------------------------------- Rovo actions
// Rovo is the free AI layer: it reads the evidence, explains it, and can save a
// refined classification. Code still owns every decision.

// The person chatting with the agent: Rovo actions get the caller in context.principal.
const caller = (context) => context?.principal?.accountId;

export async function getCaseEvidence(payload, context) {
  const key = payload.issueKey;
  const c = await L.getCase(key);
  if (!c) return { error: `No Unwind case on ${key}. Open the "Who depends on this?" panel to set one up.` };
  const s = await L.getScan(key, caller(context));
  if (!s) return { case: c, error: 'You have not scanned this case yet. Click "Find possible consumers" in the panel; the scan only shows what you can read.' };
  const dismissed = new Set((await L.getDismissed(key, c.provider)).map((d) => d.key));
  return {
    case: c,
    coverage: s.coverage || [],
    labelling: s.labelling || { by: "rules" },
    candidates: (s.candidates || []).map((x) => ({
      consumer: x.consumer, signal: x.signal, dismissed: dismissed.has(x.consumer.toLowerCase()),
      evidence: x.evidence.map((e) => ({ text: e.text, url: e.url, source: e.source, signal: e.signal, labelledBy: e.labelledBy, reason: e.reason })),
    })),
  };
}

export async function classifyCandidate(payload, context) {
  const key = payload.issueKey;
  const s = await L.getScan(key, caller(context));
  if (!s) return { error: 'Run a scan first.' };
  const allowed = ['current', 'historical', 'ambiguous'];
  if (!allowed.includes(payload.signal)) return { error: `signal must be one of ${allowed.join(', ')}` };
  let found = false;
  s.candidates = s.candidates.map((c) => {
    if (c.consumer.toLowerCase() !== String(payload.consumer).toLowerCase()) return c;
    found = true;
    return { ...c, signal: payload.signal, rovoReason: String(payload.reason || '').slice(0, 500) };
  });
  if (!found) return { error: `No candidate named ${payload.consumer} in this case.` };
  await L.saveScan(key, caller(context), s);
  return { ok: true };
}

// ask-owners (Rovo action and external MCP tool): "Ask N teams" for one change issue, as the calling user. Never
// guesses an issue, never approves, answers or deletes anything.
export async function askOwners(payload, context) {
  const key = String(payload?.issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) {
    return { ok: false, error: 'Give the Jira issue key of the change, for example KAN-9. Unwind won\'t guess which change to ask about.' };
  }
  const c = await L.getCase(key);
  if (!c) return { ok: false, error: `No Unwind review on ${key}. Open the issue, choose "Who depends on this?" from the apps button and set it up first.` };
  const accountId = caller(context);
  const { created, state } = await askTeams(key, accountId, payload?.teams ? { only: splitList(payload.teams) } : {});
  const asked = created.filter((x) => x.questionKey).map((x) => ({ consumer: x.consumer, questionKey: x.questionKey }));
  const failed = created.filter((x) => x.error).map((x) => ({ consumer: x.consumer, error: x.error }));
  const alreadyWaiting = state.decision.rows.filter((r) => r.outcome === 'awaiting')
    .map((r) => ({ consumer: r.consumer, questionKey: r.asked?.questionKey || null }));
  const scanned = !!state.scan;
  let message;
  if (asked.length) message = `Created ${asked.length} question task${asked.length === 1 ? '' : 's'}: ${asked.map((x) => `${x.questionKey} (${x.consumer})`).join(', ')}.`;
  else if (alreadyWaiting.length) message = `No new questions: every team without an answer already has an open question (${alreadyWaiting.map((x) => `${x.questionKey || '?'} ${x.consumer}`).join(', ')}). Unwind doesn't ask a team twice.`;
  else if (!scanned) message = `No new questions: no scan on ${key} for you yet. Open ${key}, choose "Who depends on this?" and click Find possible consumers first. Unknown ≠ unused.`;
  else message = 'No new questions: every team found has a usable answer for this change.';
  return { ok: failed.length === 0, issueKey: key, provider: c.provider, message, asked, alreadyWaiting, failed, status: state.decision.status, summary: state.decision.summary };
}

export async function assessChange(payload) {
  const [cases, assertions, questions] = await Promise.all([L.listCases(), L.listAssertions(), L.listQuestions()]);
  let site = '';
  try { site = await siteUrl(); } catch { site = ''; }
  return assessReply(payload || {}, { cases, assertions, questions }, site);
}

// confluence:contentBylineItem dynamicProperties: the byline title on every page, e.g. "CustomerSync: 3 depend".
export async function bylineProps(payload) {
  const contentId = payload?.extension?.content?.id || payload?.context?.extension?.content?.id;
  const fallback = { title: 'Unwind', tooltip: "Who depends on the APIs this page mentions" };
  if (!contentId) {
    console.error('[unwind] bylineProps: no content id', JSON.stringify(Object.keys(payload || {})), JSON.stringify(Object.keys(payload?.extension || {})));
    return fallback;
  }
  try {
    const info = await pageInfo(contentId);
    if (info.mode !== 'mentions') return fallback;
    return { title: info.status.value.label, tooltip: `What owners have told Unwind about ${info.providers.map((p) => p.provider).join(', ')}` };
  } catch (e) {
    console.error('[unwind] bylineProps failed', contentId, e?.message);
    return fallback;
  }
}
