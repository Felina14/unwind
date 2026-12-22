// Overview: KPI tiles, APIs, open changes, waiting questions, recent activity. Data: resolver getDashboard.
import React, { useCallback, useEffect, useState } from 'react';
import { invoke, router } from '@forge/bridge';
import Button from '@atlaskit/button/new';
import Spinner from '@atlaskit/spinner';
import Tooltip from '@atlaskit/tooltip';
import { Status, Count, CASE, Avatar, IssueLink, shortDate, plural } from './ui.jsx';

function ApisTable({ apis, onOpen }) {
  if (!apis.length) return <p className="empty-inline">No APIs yet.</p>;
  return (
    <table className="u">
      <thead>
        <tr>
          <th>API</th><th className="num">Depend</th><th className="num">Waiting</th><th className="num">Don't depend</th>
          <th className="num">Open changes</th><th>Last confirmed</th>
        </tr>
      </thead>
      <tbody>
        {apis.map((a) => (
          <tr key={a.slug} className="click" onClick={() => onOpen(a.slug)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(a.slug); }}>
            <td>
              <div className="api-name">{a.provider}</div>
              {a.aliases.length ? <div className="aliases">{a.aliases.join(' · ')}</div> : null}
            </td>
            <td className="num"><Count n={a.depend} appearance="removed" /></td>
            <td className="num"><Count n={a.waiting} appearance="moved" /></td>
            <td className="num"><Count n={a.notDependent} appearance="success" /></td>
            <td className="num">{a.openChanges || <span className="dash">–</span>}</td>
            <td>{a.lastConfirmed ? shortDate(a.lastConfirmed) : <span className="dash">–</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const what = (c) => (c.kind === 'retire'
  ? `Retire ${c.version || ''}`.trim()
  : `Breaking change${c.interfaces.length ? `: ${c.interfaces.join(', ')}` : ''}${c.version ? ` (${c.version})` : ''}`);

function Changes({ changes }) {
  if (!changes.length) return <p className="empty-inline">No changes under review.</p>;
  return (
    <ul className="list">
      {changes.map((c) => {
        const s = c.summary;
        const parts = [s.blocks ? `${s.blocks} depend` : null, s.awaiting ? `${s.awaiting} waiting` : null, s.questionsNeeded ? `${s.questionsNeeded} to ask` : null, c.fromMemory ? `${c.fromMemory} from memory` : null].filter(Boolean);
        return (
          <li key={c.issueKey}>
            <div className="grow">
              <div className="title">{c.provider} <span className="dash">·</span> <IssueLink issueKey={c.issueKey} /></div>
              <div className="meta">{what(c)}{parts.length ? ` · ${parts.join(' · ')}` : ''}</div>
            </div>
            <Status map={CASE} value={c.status} />
          </li>
        );
      })}
    </ul>
  );
}

function Waiting({ waiting }) {
  if (!waiting.length) return <p className="empty-inline">Every question has an answer.</p>;
  return (
    <ul className="list">
      {waiting.map((w) => (
        <li key={w.questionKey}>
          <Avatar name={w.assignee} />
          <div className="grow">
            <div className="title">{w.consumer}</div>
            <div className="meta">{w.provider}{w.version ? ` ${w.version}` : ''} · <IssueLink issueKey={w.questionKey} /> · asked by <IssueLink issueKey={w.caseKey} /></div>
          </div>
          <div className="right">
            {w.due ? <div className={w.overdue ? 'overdue' : ''}>{w.overdue ? 'Overdue · ' : 'Due '}{shortDate(w.due)}</div> : null}
            <div>{w.assignee || 'Unassigned'}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

const ANSWER_TEXT = { dependent: 'depends on it', not_dependent: "doesn't depend on it", unsure: 'is not sure' };
function activityText(a) {
  if (a.type === 'registration') return <><strong>{a.consumer}</strong> registered as a consumer from a comment</>;
  if (a.type === 'asked') return <>Unwind asked <strong>{a.consumer}</strong></>;
  if (a.type === 'superseded') return <><strong>{a.consumer}</strong>'s earlier answer was replaced by a newer one</>;
  return <><strong>{a.consumer}</strong> answered: {ANSWER_TEXT[a.status] || a.status}</>;
}

function Activity({ activity }) {
  if (!activity.length) return <p className="empty-inline">Nothing yet.</p>;
  return (
    <ul className="list">
      {activity.map((a, i) => (
        <li key={i}>
          <span className={`dot ${a.type === 'answer' ? a.status : a.type}`} />
          <div className="grow">
            <div>{activityText(a)}</div>
            <div className="meta">{a.provider}{a.key ? <> · <IssueLink issueKey={a.key} /></> : null}</div>
          </div>
          <div className="right">{shortDate(a.at)}</div>
        </li>
      ))}
    </ul>
  );
}

// Empty state: load the CustomerSync story into a Jira project the user picks (Jira only, as the user).
function DemoLoader({ onLoaded }) {
  const [projects, setProjects] = useState(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  useEffect(() => {
    invoke('listDemoProjects').then((r) => {
      setProjects(r.ok ? r.projects : []);
      if (r.ok && r.projects.length) setKey(r.projects[0].key);
      if (!r.ok) setResult({ ok: false, error: r.error });
    }).catch((e) => { setProjects([]); setResult({ ok: false, error: e?.message || String(e) }); });
  }, []);
  const load = () => {
    setBusy(true); setResult(null);
    invoke('loadDemoData', { projectKey: key }).then((r) => { setResult(r); if (r.ok) onLoaded(); })
      .catch((e) => setResult({ ok: false, error: e?.message || String(e) })).finally(() => setBusy(false));
  };
  const open = (k) => router.open(`/browse/${k}`);
  return (
    <div className="demo">
      <p>Or try the demo story: an API called CustomerSync, four teams that mention it, and two changes to review.</p>
      {projects === null ? <p className="meta loading" role="status"><Spinner size="small" label="Loading your projects" /> Loading your projects…</p> : projects.length === 0 ? null : (
        <div className="demo-row">
          <label htmlFor="demo-project">Jira project</label>
          <select id="demo-project" value={key} onChange={(e) => setKey(e.target.value)} disabled={busy}>
            {projects.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.key})</option>)}
          </select>
          <Button appearance="primary" onClick={load} isDisabled={busy || !key}>{busy ? 'Loading…' : 'Load demo data'}</Button>
        </div>
      )}
      <p className="meta">Creates 6 Jira issues and 3 comments in that project, as you. Running it again creates nothing new. No Confluence pages.</p>
      {result && !result.ok && <p className="demo-error">Couldn't load the demo data: {result.error}</p>}
      {result && result.ok && (
        <p>{result.created ? 'Demo data loaded.' : `Demo data is already in ${result.projectKey}.`} Next: open{' '}
          {result.retire ? <button type="button" className="link" onClick={() => open(result.retire)}>{result.retire} Retire CustomerSync v1</button> : 'the issue Retire CustomerSync v1'}
          , choose <strong>Who depends on this?</strong> from the apps button under the title, and click <strong>Find possible consumers</strong>. Both changes are already set up.
          {result.rename ? <> Then try <button type="button" className="link" onClick={() => open(result.rename)}>{result.rename}</button> (a breaking change to export_status).</> : null}
        </p>
      )}
    </div>
  );
}

export default function Dashboard({ onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true); setError(null);
    return invoke('getDashboard').then(setData).catch((e) => setError(e?.message || String(e))).finally(() => setBusy(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const header = (
    <div className="header">
      {/* Jira renders the page title ("Unwind") above the iframe, so the page itself starts with the tagline. */}
      <p className="sub tagline">Know who depends on it. Ask once. Remember for the next change.</p>
      <Button appearance="subtle" onClick={load} isDisabled={busy}>{busy ? 'Refreshing…' : 'Refresh'}</Button>
    </div>
  );

  if (error) return <div className="page">{header}<div className="card error"><h2>Couldn't load the dashboard</h2><p>{error}</p></div></div>;
  if (!data) return <div className="page">{header}<div className="empty" role="status"><Spinner size="large" label="Loading Unwind" /><p>Loading Unwind…</p></div></div>;

  const k = data.kpis;
  if (!k.apis) {
    return (
      <div className="page">{header}
        <section className="dhero onboard">
          <div className="dhero-main">
            <h1 className="dh-title"><span className="v">Know who depends on it.</span> <span className="m">Ask once. Remember for the next change.</span></h1>
            <p className="dh-sub">Open the Jira issue for a change to a shared API, choose <b>Who depends on this?</b> from the apps button under the title, and start a review. Or load the demo story below.</p>
          </div>
        </section>
        <div className="card"><DemoLoader onLoaded={() => {}} /></div>
      </div>
    );
  }

  return (
    <div className="page">
      {header}
      <section className="dhero">
        <div className="dhero-main">
          <h1 className="dh-title"><span className="v">{plural(k.avoided.count, 'question')} avoided</span> <span className="m">by remembering what owners said.</span></h1>
          <p className="dh-sub">{plural(k.avoided.of, 'consumer')} checked across {plural(k.avoided.cases, 'change')}. An answer is reused only when a later change falls inside the versions, environments and fields it covers.</p>
        </div>
        <div className="dh-stats">
          <Tooltip content="Dependencies confirmed by their owners, across every API." position="bottom"><div className="dh-stat"><b className="red">{k.dependencies.count}</b><span>confirmed dependencies<br />across {plural(k.dependencies.teams, 'team')}</span></div></Tooltip>
          <Tooltip content="Open questions. A team that hasn't answered counts as unknown, never as a yes." position="bottom"><div className="dh-stat"><b className="amber">{k.waiting.count}</b><span>waiting for an answer<br />{k.waiting.overdue ? <em>{k.waiting.overdue} overdue</em> : 'none overdue'}</span></div></Tooltip>
          <div className="dh-stat"><b>{k.apis}</b><span>APIs tracked<br />{plural(data.changes.length, 'change')} reviewed</span></div>
        </div>
      </section>

      {/* Two independent columns, so a long list on one side never leaves a gap on the other. */}
      <div className="row">
        <div className="col">
          <div className="card">
            <h2>APIs</h2>
            <p className="hint">Teams per API, from current owner answers. Select an API for its consumers by version.</p>
            <ApisTable apis={data.apis} onOpen={onOpen} />
          </div>
          <div className="card">
            <h2>Waiting for answers</h2>
            <p className="hint">Overdue first.</p>
            <Waiting waiting={data.waiting} />
          </div>
        </div>
        <div className="col">
          <div className="card">
            <h2>Changes</h2>
            <p className="hint">Each change decided from answers and open questions.</p>
            <Changes changes={data.changes} />
          </div>
          <div className="card">
            <h2>Recent activity</h2>
            <p className="hint">Answers, registrations and questions, newest first.</p>
            <Activity activity={data.activity} />
          </div>
        </div>
      </div>
    </div>
  );
}
