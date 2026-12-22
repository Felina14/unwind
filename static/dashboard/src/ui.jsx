// Small shared pieces: status lozenges, dates, avatars, issue links.
import React from 'react';
import { router } from '@forge/bridge';

// Status colours are reserved for status: red = depends (blocks), amber = waiting, green = doesn't depend.
// Pills use design-token bold status fills, sized to stay legible in a 1080p screen recording (Atlaskit's Lozenge
// has a fixed 11px font). Appearance names follow Lozenge: removed, moved, success, default.
export const ANSWER = {
  dependent: { label: 'Depends', appearance: 'removed' },
  not_dependent: { label: "Doesn't depend", appearance: 'success' },
  unsure: { label: 'Not sure', appearance: 'default' },
  waiting: { label: 'No answer yet', appearance: 'moved' },
};
export const CASE = {
  blocked: { label: 'Blocked', appearance: 'removed' },
  unresolved: { label: 'Unresolved', appearance: 'moved' },
  eligible_for_approval: { label: 'Eligible for owner approval', appearance: 'success' },
  no_known_consumers: { label: 'No known consumers', appearance: 'default' },
};

export const Pill = ({ appearance = 'default', count, children }) => (
  <span className={`pill pill-${appearance}${count ? ' pill-count' : ''}`}>{children}</span>
);

export const Status = ({ map, value }) => {
  const s = map[value] || { label: value, appearance: 'default' };
  return <Pill appearance={s.appearance}>{s.label}</Pill>;
};

export function Count({ n, appearance }) {
  return n ? <Pill appearance={appearance} count>{n}</Pill> : <span className="dash">–</span>;
}

export const shortDate = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export function Avatar({ name }) {
  if (!name) return <span className="avatar none" title="Unassigned">?</span>;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return <span className="avatar" title={name}>{initials}</span>;
}

// Issue links open in a new Jira tab through the Forge router (relative URL: no confirmation prompt).
export function IssueLink({ issueKey }) {
  if (!issueKey) return null;
  return <button type="button" className="link" onClick={(e) => { e.stopPropagation(); router.open(`/browse/${issueKey}`); }}>{issueKey}</button>;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
