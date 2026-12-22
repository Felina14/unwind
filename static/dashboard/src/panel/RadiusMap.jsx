// The blast radius: the API in the centre, every known team around it, coloured by outcome. Solid lines are
// answers; dashed lines are unknowns (asked and waiting, or not asked yet). Hovering a team here or in the list
// highlights the same team in both.
import React from 'react';
import { initials, OUTCOME } from './model.js';

const W = 280;
const H = 264;
const CX = W / 2;
const CY = H / 2 + 4;
const MAX = 10;

const STYLE = {
  blocks: { edge: '#ef4444', dash: null, width: 2, fill: 'var(--uw-red-soft)', stroke: '#ef4444', ink: 'var(--uw-red-ink)' },
  cleared: { edge: '#12b76a', dash: null, width: 1.5, fill: 'var(--uw-green-soft)', stroke: '#12b76a', ink: 'var(--uw-green-ink)' },
  awaiting: { edge: '#f59e0b', dash: '4 4', width: 1.5, fill: 'var(--uw-amber-soft)', stroke: '#f59e0b', ink: 'var(--uw-amber-ink)' },
  ask: { edge: '#f59e0b', dash: '2 5', width: 1.5, fill: 'var(--uw-card)', stroke: '#f59e0b', ink: 'var(--uw-amber-ink)', nodeDash: '3 3' },
};

const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export default function RadiusMap({ provider, version, rows, hovered, onHover, onPick }) {
  const shown = rows.slice(0, MAX);
  const extra = rows.length - shown.length;
  const r = shown.length <= 4 ? 88 : 96;
  const start = -Math.PI / 2 - (shown.length === 2 ? Math.PI / 4 : 0);
  const pos = shown.map((_, i) => {
    const a = start + (i * 2 * Math.PI) / Math.max(shown.length, 1);
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  });
  const focus = hovered != null && shown.some((x) => x.consumer === hovered);

  return (
    <div className={`card map${focus ? ' focus' : ''}`}>
      <div className="card-h"><b>Blast radius</b><span>Teams around {provider}{version ? ` ${version}` : ''}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${rows.length} teams around ${provider}`}>
        <circle cx={CX} cy={CY} r={r} fill="none" stroke="var(--uw-line)" strokeDasharray="2 6" />
        <circle cx={CX} cy={CY} r={r / 2} fill="none" stroke="var(--uw-line)" opacity="0.6" />
        {shown.map((t, i) => {
          const s = STYLE[t.outcome];
          return (
            <line key={`e${t.consumer}`} className={`edge${hovered === t.consumer ? ' on' : ''}`} x1={CX} y1={CY} x2={pos[i][0]} y2={pos[i][1]}
              stroke={s.edge} strokeWidth={hovered === t.consumer ? s.width + 1 : s.width} strokeDasharray={s.dash || undefined} strokeLinecap="round"
              opacity={t.outcome === 'ask' ? 0.7 : 1} />
          );
        })}
        <g>
          <circle cx={CX} cy={CY} r="40" fill="#0b1220" />
          <circle cx={CX} cy={CY} r="40" fill="none" stroke="rgba(255,255,255,0.14)" />
          <text x={CX} y={version ? CY - 1 : CY + 4} textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="600">{short(provider, 12)}</text>
          {version ? <text x={CX} y={CY + 13} textAnchor="middle" fill="#93a0b4" fontSize="10" fontFamily="var(--uw-mono)">{short(version, 10)}</text> : null}
        </g>
        {shown.map((t, i) => {
          const s = STYLE[t.outcome];
          const [x, y] = pos[i];
          const on = hovered === t.consumer;
          return (
            <g key={`n${t.consumer}`} className={`node${on ? ' on' : ''}`} tabIndex={0} role="button"
              aria-label={`${t.consumer}: ${OUTCOME[t.outcome].label}`}
              onMouseEnter={() => onHover(t.consumer)} onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(t.consumer)} onBlur={() => onHover(null)}
              onClick={() => onPick(t.consumer)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(t.consumer); } }}>
              <title>{`${t.consumer}: ${OUTCOME[t.outcome].label}`}</title>
              {t.outcome === 'awaiting' ? <circle className="pulse" cx={x} cy={y} r="18" fill="none" stroke={s.stroke} strokeWidth="1.5" /> : null}
              <circle className="ring" cx={x} cy={y} r="18" fill={s.fill} stroke={s.stroke} strokeWidth={t.outcome === 'blocks' ? 2 : 1.5} strokeDasharray={s.nodeDash || undefined} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={s.ink}>{initials(t.consumer)}</text>
            </g>
          );
        })}
        {extra > 0 ? <text x={W - 10} y={H - 8} textAnchor="end" fontSize="11" fill="var(--uw-faint)">+{extra} more in the list</text> : null}
      </svg>
    </div>
  );
}
