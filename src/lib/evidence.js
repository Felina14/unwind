// Reads evidence from Jira and Confluence AS THE USER, so nobody sees what
// they are not allowed to see. Records coverage so "found nothing" is never
// confused with "couldn't look".
import { asUser, route } from '@forge/api';
import { jiraScanJql, isUnwindOwn, adfToText, stripHtml, snippets, classify, attributeConsumer, groupCandidates, mentionsAny, isSelfReference } from './text.js';
import { labelEvidence } from './bedrock.js';
import { applyLabels } from './nova.js';

const MAX_ISSUES = 25;
const MAX_PAGES = 25;

const quote = (s) => '"' + String(s).replace(/"/g, '\\"') + '"';

async function searchJira(aliases, excludeKey, projects, coverage) {
  // Leaves out Unwind's own change, question and registered issues (text.js explains why).
  const jql = jiraScanJql(aliases, excludeKey, projects);

  const res = await asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql,
      maxResults: MAX_ISSUES,
      fields: ['summary', 'description', 'project', 'labels', 'assignee', 'reporter', 'updated'],
    }),
  });
  if (!res.ok) {
    coverage.push({ source: 'jira', ok: false, status: res.status, detail: (await res.text()).slice(0, 200) });
    return [];
  }
  const data = await res.json();
  const issues = data.issues || [];
  coverage.push({ source: 'jira', ok: true, scanned: issues.length, truncated: !data.isLast && issues.length >= MAX_ISSUES, jql });

  const site = await siteUrl();
  const items = [];
  for (const issue of issues) {
    const f = issue.fields || {};
    if (isUnwindOwn(f.labels)) continue; // the search already excludes these; kept in case a label filter misses
    const consumer = attributeConsumer({ labels: f.labels, title: f.summary, container: f.project?.name });
    const owner = f.assignee?.accountId || f.reporter?.accountId || null;
    const url = `${site}/browse/${issue.key}`;
    const body = `${f.summary}\n${adfToText(f.description)}`;
    for (const s of snippets(body, aliases)) {
      items.push({ source: 'jira-issue', key: issue.key, url, title: f.summary, consumer, text: s, signal: classify(s), authorAccountId: owner, updated: f.updated });
    }
    // Comments carry most of the "we're hitting that endpoint" evidence.
    const cr = await asUser().requestJira(route`/rest/api/3/issue/${issue.key}/comment?maxResults=50&orderBy=-created`, { headers: { Accept: 'application/json' } });
    if (!cr.ok) { coverage.push({ source: 'jira-comments', key: issue.key, ok: false, status: cr.status }); continue; }
    const comments = (await cr.json()).comments || [];
    for (const c of comments) {
      for (const s of snippets(adfToText(c.body), aliases)) {
        items.push({
          source: 'jira-comment', key: issue.key, url: `${url}?focusedCommentId=${c.id}`, title: f.summary,
          consumer, text: s, signal: classify(s), authorAccountId: c.author?.accountId || owner, updated: c.updated,
        });
      }
    }
  }
  return items;
}

async function searchConfluence(aliases, spaceKeys, coverage) {
  let cql = '(' + aliases.map((a) => `text ~ ${quote(a)}`).join(' OR ') + ') AND type = page';
  if (spaceKeys?.length) cql += ` AND space in (${spaceKeys.join(',')})`;
  const params = new URLSearchParams({ cql, limit: String(MAX_PAGES), excerpt: 'highlight', expand: 'content.history' });
  const res = await asUser().requestConfluence(route`/wiki/rest/api/search?${params}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    coverage.push({ source: 'confluence', ok: false, status: res.status, detail: (await res.text()).slice(0, 200) });
    return [];
  }
  const data = await res.json();
  const results = data.results || [];
  const base = data._links?.base || '';
  // Keep only pages whose title or excerpt really names the provider or an alias.
  const kept = results.filter((r) => mentionsAny(`${r.title || ''} ${stripHtml(r.excerpt)}`, aliases));
  coverage.push({ source: 'confluence', ok: true, scanned: results.length, ignored: results.length - kept.length, truncated: results.length >= MAX_PAGES, cql });
  return kept.map((r) => {
    const text = stripHtml(r.excerpt);
    return {
      source: 'confluence-page',
      key: r.content?.id,
      url: base + (r.url || r.content?._links?.webui || ''),
      title: r.title || r.content?.title,
      consumer: attributeConsumer({ title: r.title, container: r.resultGlobalContainer?.title }),
      text,
      signal: classify(text),
      authorAccountId: r.content?.history?.createdBy?.accountId || null,
      updated: r.lastModified,
    };
  });
}

let cachedSite = null;
export async function siteUrl() {
  if (cachedSite) return cachedSite;
  const r = await asUser().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } });
  cachedSite = r.ok ? (await r.json()).baseUrl : '';
  return cachedSite;
}

export async function scan({ provider, aliases = [], excludeKey, projects, spaceKeys }) {
  const terms = [...new Set([provider, ...aliases].map((s) => String(s).trim()).filter(Boolean))];
  const coverage = [];
  const [j, c] = await Promise.all([
    searchJira(terms, excludeKey, projects, coverage).catch((e) => { coverage.push({ source: 'jira', ok: false, detail: String(e) }); return []; }),
    searchConfluence(terms, spaceKeys, coverage).catch((e) => { coverage.push({ source: 'confluence', ok: false, detail: String(e) }); return []; }),
  ]);
  // The provider's own docs are not consumers: drop them before labelling, so no model tokens go there.
  const relevant = [...j, ...c].filter((it) => !isSelfReference(it.consumer, provider));
  // Nova labels each snippet current / historical / ambiguous with a reason. On any failure the rules
  // labels from classify() stay. The labels only describe evidence; rules.js decides every outcome.
  const nova = await labelEvidence(provider, relevant);
  const items = applyLabels(relevant, nova.labels, nova.model);
  const labelling = { by: nova.model || 'rules', note: nova.note, sent: nova.sent, labelled: nova.labels?.size || 0 };
  return { terms, coverage, items, labelling, candidates: groupCandidates(items, provider), scannedAt: new Date().toISOString() };
}
