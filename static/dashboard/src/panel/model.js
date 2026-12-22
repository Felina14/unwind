// Panel view model: labels, ordering and the verdict copy. Decisions come from the resolver (rules.js); this only
// words them. Never says "safe": the most it says is "clear for owner approval".
import { router } from '@forge/bridge';

export const OUTCOME = {
  blocks: { label: 'Depends', order: 0 },
  awaiting: { label: 'Waiting', order: 1 },
  ask: { label: 'Needs a question', order: 2 },
  cleared: { label: 'Cleared', order: 3 },
};

export const ANSWER_TEXT = { dependent: 'we depend on it', not_dependent: "we don't depend on it", unsure: 'not sure' };

export const initials = (name) => String(name || '?').split(/[\s_-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const shortDate = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
// Whole days past a due date (YYYY-MM-DD, due at the end of that day). 0 when not overdue or no date.
export function overdueDays(due, now = new Date()) {
  if (!due) return 0;
  const end = new Date(`${String(due).slice(0, 10)}T23:59:59`);
  const days = Math.floor((now - end) / 864e5) + 1;
  return now > end ? Math.max(days, 1) : 0;
}

// Show the model's reason only when it adds something the quote doesn't already say.
export function reasonAdds(reason, quote) {
  const words = (x) => String(x || '').toLowerCase().match(/[a-z0-9_/.-]{4,}/g) || [];
  const r = words(reason);
  if (!r.length) return false;
  const q = new Set(words(quote));
  return r.filter((w) => q.has(w)).length / r.length < 0.6;
}

export const openIssue = (key) => router.open(`/browse/${key}`);
export const list = (xs) => (Array.isArray(xs) ? xs : String(xs || '').split(',')).map((x) => String(x).trim()).filter(Boolean);

export const sortRows = (rows) => [...rows].sort((a, b) => OUTCOME[a.outcome].order - OUTCOME[b.outcome].order || a.consumer.localeCompare(b.consumer));

// The hero: state label, colours, headline and the one-sentence why.
export function verdict(state) {
  const { case: c, scan, decision } = state;
  const s = decision.summary;
  const rows = decision.rows;
  const blockers = rows.filter((r) => r.outcome === 'blocks');
  const waiting = rows.filter((r) => r.outcome === 'awaiting').length;
  const toAsk = s.questionsNeeded || 0;
  const unknown = waiting + toAsk;
  const what = `${c.provider}${c.version ? ` ${c.version}` : ''}`;

  if (decision.status === 'blocked') {
    const fromMemory = blockers.some((b) => b.basis && !b.basis.thisCase);
    return {
      tone: 'red', label: 'Blocked', hl: 'Blocked.',
      mute: `${blockers.length} ${blockers.length === 1 ? 'depends' : 'depend'}${unknown ? `, ${unknown} unknown` : ''}.`,
      blockers, unknown, fromMemory, what,
    };
  }
  if (decision.status === 'unresolved') {
    return { tone: 'amber', label: 'Unresolved', hl: 'Unresolved.', mute: `${unknown} of ${plural(rows.length, 'team')} unknown.`, waiting, toAsk, what };
  }
  if (decision.status === 'eligible_for_approval') {
    return { tone: 'green', label: 'Ready for owner approval', hl: 'Clear for owner approval.', mute: '', what };
  }
  return scan
    ? { tone: 'blue', label: 'No consumers found', hl: 'No consumers found.', mute: 'Yet.', scanned: true, what }
    : { tone: 'blue', label: 'Not scanned yet', hl: `Who depends on ${c.provider}?`, mute: '', scanned: false, what };
}

export const TONE = {
  red: { state: '#fca5a5', hl: '#ff6b6b', glow: 'rgba(239, 68, 68, 0.5)' },
  amber: { state: '#fcd34d', hl: '#fbbf24', glow: 'rgba(245, 158, 11, 0.42)' },
  green: { state: '#6ee7b7', hl: '#34d399', glow: 'rgba(18, 183, 106, 0.42)' },
  blue: { state: '#bfdbfe', hl: '#93c5fd', glow: 'rgba(59, 130, 246, 0.42)' },
};

export const SEG = { blocks: '#ef4444', awaiting: '#f59e0b', ask: 'rgba(245, 158, 11, 0.4)', cleared: '#12b76a' };
