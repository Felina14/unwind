// Numbers and lists for the Unwind dashboard (Custom UI global page) and its API detail view.
// Pure: built only from what Unwind stores (cases, answers, questions), so every number on the page can be
// traced to a record. Unit-tested in test/dashboard.test.js.
import { decide, openQuestionsFor } from './rules.js';
import { buildRegistry } from './registry.js';
import { recordSlug, recordLines, activeAnswers } from './graphdoc.js';

const norm = (s) => String(s || '').trim().toLowerCase();
const day = (iso) => String(iso || '').slice(0, 10);

// The same change shape the issue panel decides with (src/index.js changeFromCase).
const split = (s) => (Array.isArray(s) ? s : String(s || '').split(',')).map((x) => x.trim()).filter(Boolean);
export function changeFromCase(c) {
  return { provider: c.provider, kind: c.kind, version: c.version || null, environment: c.environment || null, interfaces: c.kind === 'breaking' ? split(c.interfaces) : [] };
}

// Each case decided from answers and open questions only. Scans are per user, so the dashboard (which anyone can
// open) uses the same inputs as the case lozenge. A row "answered from memory" is one whose answer came from
// another case's question or from a registration: that is a question Unwind didn't have to send.
export function decideCases(cases, assertions, questions, now = new Date()) {
  return cases.map((c) => {
    const change = changeFromCase(c);
    const d = decide(change, [], assertions, openQuestionsFor(change, c.issueKey, questions), now);
    const byId = new Map(assertions.map((a) => [a.id, a]));
    const fromMemory = d.rows.filter((r) => r.basis && byId.get(r.basis.assertionId)?.caseKey !== c.issueKey).length;
    return {
      issueKey: c.issueKey, provider: c.provider, kind: c.kind, version: c.version || null, environment: c.environment || null,
      interfaces: split(c.interfaces), status: d.status, summary: d.summary, fromMemory, updatedAt: c.updatedAt || null,
    };
  });
}

const isOverdue = (q, now) => !!q.due && !q.answeredAt && q.due < day(now.toISOString());

export function buildDashboard({ cases = [], assertions = [], questions = [], now = new Date() }) {
  const registry = buildRegistry(cases, assertions, questions);
  const decided = decideCases(cases, assertions, questions, now);
  const current = assertions.filter((a) => !a.supersededBy);
  const open = questions.filter((q) => !q.answeredAt);

  const dependPairs = new Set(current.filter((a) => a.status === 'dependent').map((a) => `${norm(a.provider)}|${norm(a.consumer)}`));
  const dependTeams = new Set([...dependPairs].map((p) => p.split('|')[1]));

  const apis = [...registry.values()].map((e) => {
    const p = norm(e.provider);
    const mine = current.filter((a) => norm(a.provider) === p);
    const teams = (status) => new Set(mine.filter((a) => a.status === status).map((a) => norm(a.consumer))).size;
    const lastConfirmed = mine.map((a) => a.confirmedAt).sort().pop() || null;
    return {
      provider: e.provider, slug: recordSlug(e.provider), aliases: e.names.filter((n) => norm(n) !== p),
      depend: teams('dependent'), notDependent: teams('not_dependent'), unsure: teams('unsure'),
      waiting: new Set(open.filter((q) => norm(q.provider) === p).map((q) => norm(q.consumer))).size,
      openChanges: decided.filter((c) => norm(c.provider) === p && (c.status === 'blocked' || c.status === 'unresolved')).length,
      lastConfirmed,
    };
  }).sort((a, b) => b.depend - a.depend || b.waiting - a.waiting || a.provider.localeCompare(b.provider));

  const waiting = open.map((q) => ({
    questionKey: q.questionKey, caseKey: q.caseKey, provider: q.provider, consumer: q.consumer, version: q.version || null,
    due: q.due || null, askedAt: q.askedAt || null, overdue: isOverdue(q, now),
  })).sort((a, b) => (b.overdue - a.overdue) || String(a.due || '9999').localeCompare(String(b.due || '9999')));

  const activity = [];
  for (const a of assertions) {
    activity.push({ type: a.sourceKey ? 'registration' : 'answer', at: a.confirmedAt, provider: a.provider, consumer: a.consumer, status: a.status, key: a.questionKey || a.sourceKey || null });
  }
  for (const q of questions) if (q.askedAt) activity.push({ type: 'asked', at: q.askedAt, provider: q.provider, consumer: q.consumer, key: q.questionKey });
  const byId = new Map(assertions.map((a) => [a.id, a]));
  for (const a of assertions) {
    const newer = a.supersededBy && byId.get(a.supersededBy);
    if (newer) activity.push({ type: 'superseded', at: newer.confirmedAt, provider: a.provider, consumer: a.consumer, status: a.status, key: a.questionKey || a.sourceKey || null });
  }
  activity.sort((x, y) => String(y.at).localeCompare(String(x.at)));

  return {
    kpis: {
      apis: registry.size,
      dependencies: { count: dependPairs.size, teams: dependTeams.size },
      waiting: { count: open.length, overdue: waiting.filter((w) => w.overdue).length },
      avoided: { count: decided.reduce((n, c) => n + c.fromMemory, 0), of: decided.reduce((n, c) => n + c.summary.consumers, 0), cases: decided.length },
    },
    apis,
    changes: decided.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    waiting,
    activity: activity.slice(0, 8),
  };
}

// API detail: a matrix of teams × versions from current answers, open questions as "no answer yet" cells,
// superseded answers as history, and the exact text Rovo indexes.
export function buildApiDetail(slug, { cases = [], assertions = [], questions = [], now = new Date() }) {
  const registry = buildRegistry(cases, assertions, questions);
  const entry = [...registry.values()].find((e) => recordSlug(e.provider) === slug);
  if (!entry) return null;
  const p = norm(entry.provider);
  const current = activeAnswers(entry.provider, assertions);
  const open = questions.filter((q) => norm(q.provider) === p && !q.answeredAt);
  const versionOf = (v) => (!v || v === '*' ? '*' : v);

  const versions = new Set();
  const teams = new Map();
  const team = (name) => {
    const k = norm(name);
    if (!teams.has(k)) teams.set(k, { consumer: name, cells: {} });
    return teams.get(k);
  };
  for (const a of current) {
    const vs = a.scope?.versions?.length ? a.scope.versions.map(versionOf) : ['*'];
    for (const v of vs) {
      versions.add(v);
      const t = team(a.consumer);
      if (t.cells[v]) continue; // newest answer first: keep it
      t.cells[v] = {
        status: a.status, interfaces: a.scope?.interfaces || [], environments: a.scope?.environments || [],
        confirmedAt: a.confirmedAt, confirmedBy: a.confirmedBy || null, key: a.questionKey || a.sourceKey || null,
        source: a.sourceKey ? 'registration' : 'question', note: a.note || '',
      };
    }
  }
  for (const q of open) {
    const v = versionOf(q.version);
    versions.add(v);
    const t = team(q.consumer);
    if (!t.cells[v]) t.cells[v] = { status: 'waiting', key: q.questionKey, due: q.due || null, overdue: isOverdue(q, now) };
  }
  const order = [...versions].sort((a, b) => (a === '*') - (b === '*') || a.localeCompare(b, undefined, { numeric: true }));
  const rank = (t) => (Object.values(t.cells).some((c) => c.status === 'dependent') ? 0 : Object.values(t.cells).some((c) => c.status === 'waiting') ? 1 : 2);

  const superseded = assertions.filter((a) => norm(a.provider) === p && a.supersededBy)
    .sort((x, y) => String(y.confirmedAt).localeCompare(String(x.confirmedAt)))
    .map((a) => ({ consumer: a.consumer, status: a.status, scope: a.scope || {}, confirmedAt: a.confirmedAt, key: a.questionKey || a.sourceKey || null }));

  return {
    provider: entry.provider, slug, aliases: entry.names.filter((n) => norm(n) !== p),
    versions: order,
    teams: [...teams.values()].sort((a, b) => rank(a) - rank(b) || a.consumer.localeCompare(b.consumer)),
    superseded,
    changes: decideCases(cases.filter((c) => norm(c.provider) === p), assertions, questions, now),
    rovoText: recordLines(entry.provider, assertions)?.lines.join('\n') || null,
  };
}
