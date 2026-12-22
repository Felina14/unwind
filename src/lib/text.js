// Pure text helpers: ADF flattening, snippet extraction, consumer attribution,
// and a deterministic first-pass classifier. Rovo refines; this is the safety net.

export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'paragraph' ? '' : ' ');
  return node.type === 'paragraph' || node.type === 'heading' ? inner + '\n' : inner;
}

export function stripHtml(s) {
  return String(s || '')
    .replace(/@@@hl@@@|@@@endhl@@@/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// True when at least one alias literally appears (case-insensitive). Search engines match
// loosely (Confluence CQL can hit on "customer" alone), so every hit must pass this.
export function mentionsAny(text, aliases) {
  const t = String(text || '').toLowerCase();
  return aliases.some((a) => a && t.includes(String(a).toLowerCase()));
}

// Returns short windows of text around each alias mention.
export function snippets(text, aliases, radius = 140) {
  const out = [];
  const t = String(text || '');
  for (const alias of aliases) {
    const re = new RegExp(esc(alias), 'gi');
    let m;
    while ((m = re.exec(t)) && out.length < 5) {
      const start = Math.max(0, m.index - radius);
      const end = Math.min(t.length, m.index + alias.length + radius);
      out.push((start > 0 ? '…' : '') + t.slice(start, end).replace(/\s+/g, ' ').trim() + (end < t.length ? '…' : ''));
    }
  }
  return [...new Set(out)];
}

const HISTORICAL = /\b(migrated|no longer|deprecated|used to|moved (off|away)|retired|decommission\w*|switched to|removed|stopped using|sunset)\b/i;
const CURRENT = /\b(we('re| are)? (hitting|calling|using|consuming)|still (use|call|depend)|depends? on|monthly|nightly|weekly|daily|reconciliation|in production|prod job|scheduled)\b/i;

// 'current' | 'historical' | 'ambiguous'
export function classify(text) {
  const h = HISTORICAL.test(text);
  const c = CURRENT.test(text);
  if (h && !c) return 'historical';
  if (c && !h) return 'current';
  return 'ambiguous';
}

// Consumer team guess: a "team-xxx" label wins, then "Team Name – title" page
// prefixes, then the project/space name.
export function attributeConsumer({ labels = [], title = '', container = '' }) {
  const team = labels.find((l) => /^team[-_]/i.test(l));
  if (team) {
    return team.replace(/^team[-_]/i, '').split(/[-_]/).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  }
  const m = String(title).match(/^(.+?)\s+[–—-]\s+/);
  if (m) return m[1].trim();
  return container || 'Unknown team';
}

// Issues Unwind made or already read: its change issues, its question tasks, and ordinary issues where a team
// registered itself from a comment. Their answers are in memory already; scanning them again would attribute
// Unwind's own wording (or the registered comment) to the project, which then shows up as a made-up team.
export const UNWIND_OWN_LABELS = ['unwind-change', 'unwind-question', 'unwind-registered'];
export const isUnwindOwn = (labels = []) => labels.some((l) => UNWIND_OWN_LABELS.includes(l));

// The scan's Jira search. "labels not in" alone would also drop unlabelled issues, so allow EMPTY explicitly.
export function jiraScanJql(aliases, excludeKey, projects) {
  const q = (s) => '"' + String(s).replace(/"/g, '\\"') + '"';
  let jql = '(' + aliases.map((a) => `text ~ ${q(a)}`).join(' OR ') + ')';
  if (excludeKey) jql += ` AND key != ${excludeKey}`;
  if (projects?.length) jql += ` AND project in (${projects.join(',')})`;
  return jql + ` AND (labels is EMPTY OR labels not in (${UNWIND_OWN_LABELS.join(', ')})) ORDER BY updated DESC`;
}

// Mentions of the provider in the provider's own docs are not consumers.
export function isSelfReference(consumer, provider) {
  const n = (s) => String(s).toLowerCase().replace(/\s+/g, '');
  return n(consumer) === n(provider);
}

// Groups raw evidence items into one candidate per consumer.
export function groupCandidates(items, provider) {
  const map = new Map();
  for (const it of items) {
    if (isSelfReference(it.consumer, provider)) continue;
    const k = it.consumer.toLowerCase();
    if (!map.has(k)) map.set(k, { consumer: it.consumer, ownerAccountId: null, evidence: [] });
    const c = map.get(k);
    c.evidence.push(it);
    if (!c.ownerAccountId && it.authorAccountId) c.ownerAccountId = it.authorAccountId;
  }
  for (const c of map.values()) {
    const kinds = c.evidence.map((e) => e.signal);
    c.signal = kinds.includes('current') ? 'current' : kinds.every((k) => k === 'historical') ? 'historical' : 'ambiguous';
  }
  return [...map.values()];
}

// One coverage entry as the panel shows it. Confluence's search answers 404 on a site without Confluence
// (a Jira-only install), which is not a read failure, so it says so in plain words.
export function coverageText(x) {
  if (x.ok) return `${x.source} (${x.scanned ?? 0}${x.truncated ? '+, truncated' : ''}${x.ignored ? `, ${x.ignored} without a real mention` : ''})`;
  if (x.source === 'confluence' && x.status === 404) return 'Confluence not installed';
  return `${x.source} (could not read: ${x.status || 'error'})`;
}

// The reason a "we depend on it" answer clears a change to other fields, naming the fields they gave.
export function usesOnlyText(fields) {
  const xs = (fields || []).filter((f) => f && f !== '*');
  return xs.length ? `uses ${xs.join(', ')} only` : 'depends on other interfaces only';
}
