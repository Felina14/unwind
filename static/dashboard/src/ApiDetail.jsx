// One API: consumers by version, changes under review, superseded answers, and the exact text Rovo indexes.
// Data: resolver getApiDetail.
import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import Spinner from '@atlaskit/spinner';
import Tooltip from '@atlaskit/tooltip';
import { Status, ANSWER, CASE, IssueLink, shortDate, dateTime } from './ui.jsx';

const versionLabel = (v) => (v === '*' ? 'All versions' : v);
const list = (xs) => (xs && xs.length && !(xs.length === 1 && xs[0] === '*') ? xs.join(', ') : null);

function CellTip({ c }) {
  if (c.status === 'waiting') return <span>Question {c.key}{c.due ? `, due ${shortDate(c.due)}` : ''}. No answer yet: unknown, never a yes.</span>;
  return (
    <span>
      {c.source === 'registration' ? 'Registered from a comment' : 'Answered'}
      {c.confirmedByName ? ` by ${c.confirmedByName}` : ''} on {shortDate(c.confirmedAt)}
      {c.key ? ` (${c.key})` : ''}. Environments: {list(c.environments) || 'all'}.{c.note ? ` Note: ${c.note}` : ''}
    </span>
  );
}

function Cell({ c }) {
  if (!c) return <span className="dash">–</span>;
  const fields = list(c.interfaces);
  return (
    <Tooltip content={<CellTip c={c} />} position="top">
      <div className="cell">
        <Status map={ANSWER} value={c.status} />
        {c.status === 'waiting'
          ? <span className={`src${c.overdue ? ' overdue' : ''}`}>{c.overdue ? 'Overdue' : c.due ? `Due ${shortDate(c.due)}` : 'Asked'} · <IssueLink issueKey={c.key} /></span>
          : <>
            <span className="fields">{fields || 'fields not given'}</span>
            <span className="src">{c.source === 'registration' ? 'Self-registered' : 'Answered'} {shortDate(c.confirmedAt)} · <IssueLink issueKey={c.key} /></span>
          </>}
      </div>
    </Tooltip>
  );
}

function Matrix({ d }) {
  if (!d.teams.length) return <p className="empty-inline">No team has answered or been asked about {d.provider} yet.</p>;
  return (
    <>
      <table className="u matrix">
        <thead>
          <tr><th>Team</th>{d.versions.map((v) => <th key={v}>{versionLabel(v)}</th>)}</tr>
        </thead>
        <tbody>
          {d.teams.map((t) => (
            <tr key={t.consumer}>
              <td className="team">{t.consumer}</td>
              {d.versions.map((v) => <td key={v}><Cell c={t.cells[v]} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="legend">
        <span>Each cell is the team's current answer for that version, with the fields they use.</span>
        <span>Hover a cell for who confirmed it and when.</span>
        <span>A blank cell means nobody has asked: unknown.</span>
      </div>
    </>
  );
}

const what = (c) => (c.kind === 'retire' ? `Retire ${c.version || ''}`.trim() : `Breaking change${c.interfaces.length ? `: ${c.interfaces.join(', ')}` : ''}${c.version ? ` (${c.version})` : ''}`);

function Publication({ p }) {
  if (!p.connected) return <div className="pub">Rovo: not connected</div>;
  if (p.ok) return <div className="pub"><strong>Published to Rovo</strong><br />{dateTime(p.at)}</div>;
  return <div className="pub">Rovo: {p.error ? `last publish failed (${p.error})` : 'not published yet'}</div>;
}

export default function ApiDetail({ slug, onBack }) {
  const [d, setD] = useState(undefined);
  const [error, setError] = useState(null);
  useEffect(() => {
    setD(undefined); setError(null);
    invoke('getApiDetail', { slug }).then(setD).catch((e) => setError(e?.message || String(e)));
  }, [slug]);

  const back = <button type="button" className="back" onClick={onBack}>← All APIs</button>;
  if (error) return <div className="page">{back}<div className="card error"><h2>Couldn't load this API</h2><p>{error}</p></div></div>;
  if (d === undefined) return <div className="page">{back}<div className="empty"><Spinner size="large" label="Loading" /></div></div>;
  if (d === null) return <div className="page">{back}<div className="card empty"><h2>Unwind doesn't know this API</h2><p>No case, answer or question mentions "{slug}".</p></div></div>;

  return (
    <div className="page">
      {back}
      <section className="dhero api">
        <div className="dhero-main">
          <h1 className="dh-title"><span className="v">{d.provider}</span></h1>
          {d.aliases.length ? <div className="chips">{d.aliases.map((a) => <span key={a} className="chip">{a}</span>)}</div> : null}
          <p className="dh-sub">{d.teams.length ? `${d.teams.length} ${d.teams.length === 1 ? 'team has' : 'teams have'} answered or been asked about ${d.provider}.` : `No team has answered or been asked about ${d.provider} yet.`} Silence is unknown, never consent.</p>
        </div>
        <Publication p={d.publication} />
      </section>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Consumers by version</h2>
        <p className="hint">Current owner answers and open questions. Silence is unknown, never consent.</p>
        <Matrix d={d} />
      </div>

      <div className="card">
        <h2>Changes</h2>
        <p className="hint">Changes to {d.provider} under review, decided from these answers.</p>
        {d.changes.length ? (
          <ul className="list">
            {d.changes.map((c) => (
              <li key={c.issueKey}>
                <div className="grow">
                  <div className="title"><IssueLink issueKey={c.issueKey} /> <span className="dash">·</span> {what(c)}</div>
                  <div className="meta">{c.summary.consumers} consumers · {c.fromMemory} answered from memory · {c.summary.awaiting} waiting{c.summary.questionsNeeded ? ` · ${c.summary.questionsNeeded} to ask` : ''}</div>
                </div>
                <Status map={CASE} value={c.status} />
              </li>
            ))}
          </ul>
        ) : <p className="empty-inline">No changes under review.</p>}

        {d.superseded.length ? (
          <details>
            <summary>Superseded answers ({d.superseded.length})</summary>
            <ul className="list">
              {d.superseded.map((s, i) => (
                <li key={i}>
                  <div className="grow"><div className="title">{s.consumer}</div><div className="meta">{(s.scope.versions || []).join(', ') || 'all versions'} · replaced by a newer answer</div></div>
                  <Status map={ANSWER} value={s.status} />
                  <div className="right">{shortDate(s.confirmedAt)}<br /><IssueLink issueKey={s.key} /></div>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {d.rovoText ? (
          <details>
            <summary>Text Rovo indexes</summary>
            <pre className="rovo">{d.rovoText}</pre>
          </details>
        ) : null}
      </div>
    </div>
  );
}
