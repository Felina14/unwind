// Seeds a demo story on YOUR developer site: one shared API (CustomerSync),
// four possible consumers with different kinds of evidence, one noise item,
// and the two change issues the demo uses.
//
// Runs on your machine with your own API token. Nothing is sent anywhere else.
//   ATLASSIAN_SITE=https://your-site.atlassian.net \
//   ATLASSIAN_EMAIL=you@example.com ATLASSIAN_API_TOKEN=... \
//   JIRA_PROJECT=ENG CONFLUENCE_SPACE=ENG  npm run seed

import { DEMO_EVIDENCE, DEMO_CHANGES, adf as doc } from '../src/lib/demo.js';

const { ATLASSIAN_SITE, ATLASSIAN_EMAIL, ATLASSIAN_API_TOKEN, JIRA_PROJECT, CONFLUENCE_SPACE } = process.env;
for (const [k, v] of Object.entries({ ATLASSIAN_SITE, ATLASSIAN_EMAIL, ATLASSIAN_API_TOKEN, JIRA_PROJECT, CONFLUENCE_SPACE })) {
  if (!v) { console.error(`Missing ${k}`); process.exit(1); }
}
const site = (/^https?:\/\//.test(ATLASSIAN_SITE) ? ATLASSIAN_SITE : `https://${ATLASSIAN_SITE}`).replace(/\/$/, ''); // accept a bare host too
const auth = 'Basic ' + Buffer.from(`${ATLASSIAN_EMAIL}:${ATLASSIAN_API_TOKEN}`).toString('base64');

async function call(method, path, body) {
  const res = await fetch(site + path, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

async function issue({ summary, description, labels = [], comments = [] }) {
  const r = await call('POST', '/rest/api/3/issue', {
    fields: { project: { key: JIRA_PROJECT }, summary, issuetype: { name: 'Task' }, labels, description: doc(description) },
  });
  for (const c of comments) await call('POST', `/rest/api/3/issue/${r.key}/comment`, { body: doc(c) });
  console.log(`  ${r.key}  ${summary}`);
  return r.key;
}

async function page(spaceId, title, html) {
  const r = await call('POST', '/wiki/api/v2/pages', {
    spaceId, status: 'current', title, body: { representation: 'storage', value: html },
  });
  console.log(`  page ${r.id}  ${title}`);
}

(async () => {
  console.log('Jira issues:');
  for (const item of DEMO_EVIDENCE) await issue(item);

  console.log('Change issues for the demo:');
  const retire = await issue(DEMO_CHANGES.retire);
  const rename = await issue(DEMO_CHANGES.rename);

  console.log('Confluence pages:');
  const done = `\nDone. Open ${site}/browse/${retire} and ${site}/browse/${rename}, then the "Who depends on this?" panel.`;
  let spaces;
  try { spaces = await call('GET', `/wiki/api/v2/spaces?keys=${encodeURIComponent(CONFLUENCE_SPACE)}`); }
  catch { console.log(`  Skipped: no Confluence on ${site} (or no access to space ${CONFLUENCE_SPACE}). The Jira demo data is complete.`); console.log(done); return; }
  const spaceId = spaces.results?.[0]?.id;
  if (!spaceId) { console.log(`  Skipped: Confluence space ${CONFLUENCE_SPACE} not found. The Jira demo data is complete.`); console.log(done); return; }
  await page(spaceId, 'Partner Portal – Integration spec',
    '<p>Partner Portal calls CustomerSync v1 to load partner customer profiles on every login.</p>');
  await page(spaceId, 'CustomerSync – Service overview',
    '<p>CustomerSync owns customer master data. v2 is the supported version.</p>');

  console.log(done);
})().catch((e) => { console.error(e.message); process.exit(1); });
