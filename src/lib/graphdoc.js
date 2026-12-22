// Builds the Teamwork Graph Document that tells Rovo who depends on a provider.
// Pure: no I/O, so it is unit-tested. One document per provider; republishing the same id with a
// higher updateSequenceNumber replaces it (Teamwork Graph is last-write-wins).

const STATUS_LINE = {
  dependent: 'Teams that still depend on it (confirmed by their owners)',
  not_dependent: 'Teams that confirmed they do not depend on it',
  unsure: 'Teams that answered "not sure"',
};

export const recordSlug = (provider) => String(provider).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const docIdFor = (provider) => `unwind-provider-${recordSlug(provider)}`;

const list = (xs) => (xs && xs.length ? xs.join(', ') : '*');
const day = (iso) => String(iso || '').slice(0, 10);

// A blank or * fields answer means the owner didn't say which fields, not "every field" (rules.js: coarse_answer).
const fieldsText = (xs) => (xs && xs.length && !(xs.length === 1 && xs[0] === '*') ? xs.join(', ') : 'not given');

function scopeText(a) {
  const s = a.scope || {};
  return `versions ${list(s.versions)}; environments ${list(s.environments)}; fields ${fieldsText(s.interfaces)}`;
}

// Current answers for a provider: same provider (case-insensitive), not superseded, newest first.
export function activeAnswers(provider, assertions) {
  const p = String(provider).toLowerCase();
  return assertions
    .filter((a) => a.provider && a.provider.toLowerCase() === p && !a.supersededBy)
    .sort((x, y) => String(y.confirmedAt).localeCompare(String(x.confirmedAt)));
}

// Every provider with at least one current answer, in first-seen spelling.
export function providersWithAnswers(assertions) {
  const seen = new Map();
  for (const a of assertions) if (a.provider && !a.supersededBy && !seen.has(a.provider.toLowerCase())) seen.set(a.provider.toLowerCase(), a.provider);
  return [...seen.values()].sort((x, y) => x.localeCompare(y));
}

export const recordTitle = (provider) => `${provider}: teams that still depend on it (Unwind)`;

// The record as plain lines: the same text Rovo indexes and the record page shows.
export function recordLines(provider, assertions) {
  const answers = activeAnswers(provider, assertions);
  if (!answers.length) return null;
  const lines = [`Teams that still depend on ${provider}, and teams that confirmed they don't, as recorded by Unwind. Each answer came from the consuming team's owner and applies only to the scope listed.`];
  const counts = {};
  for (const status of ['dependent', 'not_dependent', 'unsure']) {
    const group = answers.filter((a) => a.status === status);
    counts[status] = group.length;
    if (!group.length) continue;
    lines.push('', `${STATUS_LINE[status]}:`);
    for (const a of group) {
      const ref = a.questionKey || a.sourceKey ? ` (${a.questionKey || a.sourceKey})` : '';
      const note = a.note ? ` Note: ${a.note}.` : '';
      lines.push(`- ${a.consumer}: ${scopeText(a)}. Confirmed ${day(a.confirmedAt)}${ref}.${note}`);
    }
  }
  lines.push('', `Teams that have not answered are unknown: silence is never consent. This record is not an approval to change or retire ${provider}.`);
  return { lines, counts, answers };
}

// recordUrl: the record's own page, so Rovo cites the record rather than a Jira issue.
export function buildProviderDocument(provider, assertions, { site, now = new Date(), recordUrl } = {}) {
  const rec = recordLines(provider, assertions);
  if (!rec) return null; // nothing confirmed: publish nothing rather than an empty record
  const { lines, counts, answers } = rec;

  const newest = answers[0];
  const oldest = answers[answers.length - 1];
  const summary = [
    counts.dependent ? `${counts.dependent} depend on it` : null,
    counts.not_dependent ? `${counts.not_dependent} do not` : null,
    counts.unsure ? `${counts.unsure} not sure` : null,
  ].filter(Boolean).join(' · ');

  return {
    schemaVersion: '2.0',
    id: docIdFor(provider),
    updateSequenceNumber: now.getTime(),
    displayName: recordTitle(provider),
    description: `Owner answers recorded by Unwind: ${summary}.`,
    url: recordUrl || `${site || ''}/browse/${newest.caseKey || newest.questionKey || newest.sourceKey}`,
    createdAt: oldest.confirmedAt,
    lastUpdatedAt: newest.confirmedAt,
    permissions: [{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }],
    'atlassian:document': {
      type: { category: 'DOCUMENT', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text: lines.join('\n') },
      labels: ['unwind', 'dependency-record'],
    },
  };
}
