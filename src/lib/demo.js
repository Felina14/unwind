// The CustomerSync demo story, as data. Used by the dashboard's "Load demo data" button (Jira only, created as
// the signed-in user) and by seed/seed.js. Pure: no I/O, so it is unit-tested.

export const DEMO_LABEL = 'unwind-demo';

// Evidence issues: three possible consumers and one noise item. Each comment is the evidence a scan finds.
export const DEMO_EVIDENCE = [
  {
    summary: 'Pilot reconciliation job', description: 'Monthly reconciliation for the claims pilot.', labels: ['team-claims-pilot'],
    comments: ["We're hitting the CustomerSync /v1/export endpoint for the pilot. The monthly reconciliation reads export_status and export_date."],
  },
  {
    summary: 'Nightly billing customer lookup', description: 'Billing run enriches invoices with customer data.', labels: ['team-billing-recon'],
    comments: ['The nightly billing run depends on CustomerSync customer_lookup to fetch the billing address.'],
  },
  {
    summary: 'Move CRM sync to CRM Hub', description: 'Replace the old sync.', labels: ['team-legacy-crm-sync'],
    comments: ['Done: we migrated off CustomerSync to CRM Hub in October. No longer used.'],
  },
  { summary: 'Fix typo in onboarding guide', description: 'The CustomerSync onboarding guide misspells "endpoint".', labels: ['team-developer-docs'], comments: [] },
];

// The two change issues the demo opens.
export const DEMO_CHANGES = {
  retire: {
    summary: 'Retire CustomerSync v1', description: 'Migration to v2 is marked complete. Plan: switch off CustomerSync v1 on Friday.', labels: ['unwind-change'],
    setup: { kind: 'retire', version: 'v1', environment: 'prod', interfaces: [] },
  },
  rename: {
    summary: 'Rename export_status in CustomerSync v1', description: 'Rename export_status to export_state in the CustomerSync v1 export response.', labels: ['unwind-change', 'breaking-change'],
    setup: { kind: 'breaking', version: 'v1', environment: 'prod', interfaces: ['export_status'] },
  },
};

// The review setup Load demo data saves on a change issue, so its panel opens at "Find possible consumers"
// with nothing to type. Same shape as the saveCase resolver writes. Questions go to the demo project.
export function demoCase(item, projectKey, accountId) {
  return {
    provider: 'CustomerSync', aliases: [], ...item.setup, interfaces: [...item.setup.interfaces],
    projects: [], spaceKeys: [], questionProject: projectKey, ownerAccountId: accountId || null,
  };
}

// Projects for the picker: the user's own first, then Jira's sample "(Example) …" projects, otherwise in name order.
export function sortDemoProjects(projects = []) {
  const example = (p) => /^\(example\)/i.test(String(p.name || '').trim());
  return [...projects.filter((p) => !example(p)), ...projects.filter(example)];
}

export const adf = (...paras) => ({ type: 'doc', version: 1, content: paras.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });

export const validProjectKey = (k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]{0,19}$/.test(k);

// The issue type demo issues use: Task if the project has it, otherwise its first standard (non-subtask) type.
export function demoIssueType(issueTypes = []) {
  const standard = issueTypes.filter((t) => t && !t.subtask);
  return standard.find((t) => String(t.name).toLowerCase() === 'task') || standard[0] || null;
}

// Fields for one demo issue. Every demo issue carries DEMO_LABEL, so a second run can find them and do nothing.
export function demoFields(projectKey, issueTypeId, item) {
  return {
    project: { key: projectKey }, issuetype: { id: issueTypeId }, summary: item.summary,
    labels: [...new Set([...(item.labels || []), DEMO_LABEL])], description: adf(item.description),
  };
}
