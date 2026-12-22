// A change under review: the verdict hero, the blast-radius map, one row per team with its reason, then scan
// coverage, hidden teams and Rovo publishing.
import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import { coverageText } from '../../../../src/lib/text.js';
import RadiusMap from './RadiusMap.jsx';
import { OUTCOME, ANSWER_TEXT, TONE, SEG, initials, plural, shortDate, dateTime, openIssue, sortRows, verdict, list, overdueDays, reasonAdds } from './model.js';

const Key = ({ k, dark }) => (k ? <button type="button" className={dark ? 'link k' : 'link mono'} onClick={(e) => { e.stopPropagation(); openIssue(k); }}>{k}</button> : null);
const Spin = () => <span className="spin" aria-hidden="true" />;
const Chevron = () => <svg className="chev" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Info = () => <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M7 6.2v3.6M7 4.2v.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

const possessive = (n) => (n.endsWith('s') ? `${n}'` : `${n}'s`);
function memoryLine(blockers) {
  const mem = blockers.filter((x) => x.basis && !x.basis.thisCase).map((x) => x.consumer);
  if (!mem.length) return '';
  if (mem.length === blockers.length) return mem.length === 1 ? ' Unwind reused that answer, so nobody was asked twice.' : ' Unwind reused those answers, so nobody was asked twice.';
  return ` Unwind reused ${mem.map(possessive).join(' and ')} earlier answer${mem.length === 1 ? '' : 's'}, so ${mem.length === 1 ? 'that team wasn\'t' : 'they weren\'t'} asked again.`;
}
const names = (xs) => xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

function Why({ v, state }) {
  const c = state.case;
  if (v.tone === 'red') {
    const b = v.blockers;
    const keys = [...new Set(b.map((x) => x.basis?.questionKey || x.basis?.sourceKey).filter(Boolean))];
    return (
      <p className="why">
        <b>{names(b.map((x) => x.consumer))}</b> told Unwind they depend on {v.what}
        {keys.length ? <> <span style={{ whiteSpace: 'nowrap' }}>({keys.map((k, i) => <React.Fragment key={k}>{i ? ', ' : ''}<Key k={k} dark /></React.Fragment>)})</span></> : null}.
        {memoryLine(b)}
        {v.unknown ? ` ${plural(v.unknown, 'team')} ${v.unknown === 1 ? "hasn't" : "haven't"} answered: unknown, never a yes.` : ''}
      </p>
    );
  }
  if (v.tone === 'amber') {
    return (
      <p className="why">
        {v.toAsk ? <><b>{plural(v.toAsk, 'team')}</b> {v.toAsk === 1 ? 'has' : 'have'} no usable answer for {v.what}. Ask once; Unwind remembers the answer for the next change. </> : null}
        {v.waiting ? <><b>{plural(v.waiting, 'question')}</b> {v.waiting === 1 ? 'is' : 'are'} open. Silence counts as unknown, never a yes.</> : null}
      </p>
    );
  }
  if (v.tone === 'green') {
    return <p className="why">Every known team said this change doesn't affect what they use. Unwind never calls a change safe: the API owner still approves it.</p>;
  }
  if (v.scanned) {
    return <p className="why">Not found isn't the same as not used. Check the coverage below, add other names for {c.provider}, or ask the teams you know about.</p>;
  }
  return <p className="why">Unwind searches Jira and Confluence for teams that mention <b>{v.what}</b>, as you, so it only reads what you can read. Then it asks only the teams it has no answer from.</p>;
}

function Hero({ state, act, busy, onEdit }) {
  const { case: c, scan, decision } = state;
  const live = busy === 'runScan' ? { label: 'Scanning', hl: 'Scanning…', mute: 'Jira and Confluence, as you.' }
    : busy === 'sendQuestions' ? { label: 'Asking', hl: 'Asking…', mute: 'creating one Jira question per team.' } : null;
  const v = live ? { ...verdict(state), ...live, tone: 'blue' } : verdict(state);
  const t = TONE[v.tone];
  const s = decision.summary;
  const rows = sortRows(decision.rows);
  const ask = s.questionsNeeded || 0;
  const count = (o) => rows.filter((r) => r.outcome === o).length;
  const overdue = rows.filter((r) => r.outcome === 'awaiting' && r.asked && overdueDays((state.pending || []).find((q) => q.questionKey === r.asked.questionKey)?.due)).length;
  const scanLabel = scan ? 'Re-scan Jira and Confluence' : 'Find possible consumers';
  return (
    <section className="hero" style={{ '--glow': t.glow, '--state': t.state }} aria-live="polite">
      <div className="hero-top">
        <span className="state"><i />{v.label}</span>
        <span className="grow" />
        <span className="hchip">{c.provider}</span>
        {c.version ? <span className="hchip">{c.version}</span> : null}
        {c.environment ? <span className="hchip">{c.environment}</span> : null}
        {c.kind === 'breaking' ? <span className="hchip">{list(c.interfaces).join(', ') || 'fields'}</span> : <span className="hchip">retire</span>}
      </div>
      <h2 className="headline"><span className="hl" style={{ color: t.hl }}>{v.hl}</span>{v.mute ? <> <span className="mute">{v.mute}</span></> : null}</h2>
      {live ? <p className="why">{busy === 'runScan' ? 'Reading issues, comments and pages that mention ' + c.provider + '. Nova labels the evidence; rules in code decide. This takes up to a minute.' : 'Each question is a Jira task with a deadline, assigned to the team owner when Unwind found one.'}</p> : <Why v={v} state={state} />}
      {live ? <div className="segbar live" aria-hidden="true"><i /></div> : null}
      {rows.length && !live ? (
        <>
          <div className="segbar" aria-hidden="true">{rows.map((r, i) => <i key={r.consumer} style={{ background: SEG[r.outcome], animationDelay: `${i * 40}ms` }} />)}</div>
          <div className="legend tab">
            <span><b>{count('blocks')}</b>depend</span>
            <span><b>{count('awaiting')}</b>waiting{overdue ? <em className="over-dark"> · {overdue} overdue</em> : null}</span>
            <span><b>{ask}</b>to ask</span>
            <span><b>{count('cleared')}</b>cleared</span>
            <span className="memo"><b>{s.fromMemory ?? 0}</b>answered from memory</span>
          </div>
        </>
      ) : null}
      <div className="acts">
        {ask > 0 ? (
          <button type="button" className="btn btn-light" disabled={!!busy} onClick={() => act('sendQuestions')}>
            {busy === 'sendQuestions' ? <Spin /> : null}Ask {plural(ask, 'team')}
          </button>
        ) : null}
        <button type="button" className={`btn ${ask > 0 || scan ? 'btn-ghost-dark' : 'btn-light'}`} disabled={!!busy} onClick={() => act('runScan')}>
          {busy === 'runScan' ? <><Spin />Scanning…</> : scanLabel}
        </button>
        <button type="button" className="btn btn-text-dark" disabled={!!busy} onClick={onEdit}>Edit setup</button>
      </div>
    </section>
  );
}

function meta(r, state) {
  const due = (k) => (state.pending || []).find((q) => q.questionKey === k)?.due;
  if (r.basis) {
    const sc = r.basis.scope || {};
    const parts = [list(sc.versions).join(', ') || 'all versions', list(sc.environments).join(', ') || 'all envs'];
    const f = list(sc.interfaces).filter((x) => x !== '*');
    if (r.basis.note) parts.push(r.basis.note); else if (f.length) parts.push(f.join(', '));
    return <>{parts.join(' · ')} · <Key k={r.basis.questionKey || r.basis.sourceKey} /></>;
  }
  if (r.outcome === 'awaiting' && r.asked) {
    const d = due(r.asked.questionKey);
    const late = overdueDays(d);
    return <>Asked on <Key k={r.asked.questionKey} />{late ? <> · <span className="over">Overdue · {plural(late, 'day')}</span></> : d ? ` · due ${shortDate(d)}` : ''}{r.asked.caseKey && r.asked.caseKey !== state.case.issueKey ? <> · from <Key k={r.asked.caseKey} /></> : null}</>;
  }
  if (r.skipped.length) return <>Earlier answer not reused: {r.skipped[0].text}</>;
  if (r.evidence.length) return <>Mentioned in {plural(r.evidence.length, 'place')}</>;
  return <>No answer yet</>;
}

function Detail({ r, state, act, busy }) {
  const b = r.basis;
  const c = state.case;
  const sc = b?.scope || {};
  const touched = (v, want) => !want || !v.length || v.includes('*') || v.map((x) => x.toLowerCase()).includes(String(want).toLowerCase());
  return (
    <div className="detail">
      {b ? (
        <>
          <div>
            {b.sourceKey && !b.questionKey ? 'Registered from a comment on ' : `Answered "${ANSWER_TEXT[b.status] || b.status}" on `}<Key k={b.questionKey || b.sourceKey} />, {shortDate(b.confirmedAt)}.
            {b.thisCase ? ' Answered for this change.' : ' From memory: its scope covers this change, so Unwind didn\'t ask again.'}
          </div>
          <div className="scope" aria-label="Scope of the answer">
            {(list(sc.versions).length ? list(sc.versions) : ['all versions']).map((x) => <span key={`v${x}`} className={touched(list(sc.versions), c.version) ? '' : 'x'}>{x}</span>)}
            {(list(sc.environments).length ? list(sc.environments) : ['all envs']).map((x) => <span key={`e${x}`}>{x}</span>)}
            {list(sc.interfaces).filter((x) => x !== '*').map((x) => <span key={`f${x}`}>{x}</span>)}
          </div>
          {b.note ? <div>{b.note}.</div> : null}
        </>
      ) : null}
      {r.asked && r.asked.caseKey && r.asked.caseKey !== c.issueKey ? (
        <div>Not asked again: <Key k={r.asked.questionKey} /> from <Key k={r.asked.caseKey} /> is still open. Its answer counts here when its scope covers this change.</div>
      ) : null}
      {r.outcome === 'ask' && r.skipped.length ? <div>Earlier answer not reused: {[...new Set(r.skipped.map((x) => x.text))].join('; ')}.</div> : null}
      {r.evidence.slice(0, 3).map((e, i) => (
        <div className="ev" key={i}>
          <span className={`sig ${e.signal}`}>{e.signal}</span><q>{e.text}</q>
          <span className="src">
            <button type="button" className="link" onClick={() => (e.key ? openIssue(e.key) : window.open(e.url, '_blank', 'noopener'))}>{e.source === 'confluence-page' ? (e.title || 'Confluence page') : e.key}</button>
            {e.reason && reasonAdds(e.reason, e.text) ? ` · ${e.reason}` : ''}
          </span>
        </div>
      ))}
      {r.outcome === 'ask' && r.evidence.length ? (
        <div><button type="button" className="btn btn-plain btn-sm" disabled={!!busy} onClick={() => act('dismissCandidate', { consumer: r.consumer })}>Not relevant: hide this team</button></div>
      ) : null}
    </div>
  );
}

// One label per team from its evidence, the same way the scan groups it: current if any snippet reads as current
// use, historical if all of them read as past use, otherwise ambiguous. Nova sets these labels (rules on fallback).
function rowSignal(evidence = []) {
  const kinds = evidence.map((e) => e.signal).filter(Boolean);
  if (!kinds.length) return null;
  return kinds.includes('current') ? 'current' : kinds.every((k) => k === 'historical') ? 'historical' : 'ambiguous';
}

function Teams({ rows, state, act, busy, hovered, onHover, open, setOpen }) {
  const model = state.scan?.labelling?.by;
  const by = model && model !== 'rules' ? 'Amazon Nova' : 'the rules classifier';
  return (
    <div className="card teams" role="list">
      {rows.map((r) => {
        const isOpen = open === r.consumer;
        const memory = r.basis && !r.basis.thisCase;
        const sig = rowSignal(r.evidence);
        return (
          <div key={r.consumer} role="listitem" className={`team${hovered === r.consumer ? ' on' : ''}${isOpen ? ' open' : ''}`}
            onMouseEnter={() => onHover(r.consumer)} onMouseLeave={() => onHover(null)}>
            <button type="button" className="team-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.consumer)}>
              <span className={`av ${r.outcome}`}>{initials(r.consumer)}</span>
              <span className="tg">
                <b>{r.consumer}{memory ? <span className="memo-tag">from memory</span> : null}{sig ? <span className={`sig-chip ${sig}`} title={`How the evidence reads, labelled by ${by}`}>{sig}</span> : null}</b>
                <small>{meta(r, state)}</small>
              </span>
              <span className={`tag ${r.outcome}`}>{OUTCOME[r.outcome].label}</span>
              <Chevron />
            </button>
            {isOpen ? <Detail r={r} state={state} act={act} busy={busy} /> : null}
          </div>
        );
      })}
    </div>
  );
}

const PUBLISH_ERRORS = {
  not_connected: 'not connected. An admin adds the Unwind connector in Atlassian Administration → Connectors.',
  no_answers: 'nothing to publish yet: no team has answered.',
};

function Rovo({ graph, provider, act, busy }) {
  const [index, setIndex] = useState(null);
  if (!graph) return null;
  const p = graph.publication;
  const line = !graph.connected ? `Rovo: ${PUBLISH_ERRORS.not_connected}`
    : !p ? `Rovo: not published yet. Answers about ${provider} are published when they're saved.`
    : p.ok ? `Published to Rovo as "${p.title}", ${dateTime(p.at)}.`
    : `Rovo: last publish failed, ${PUBLISH_ERRORS[p.error] || p.error}`;
  const check = async () => { setIndex({ status: 'checking' }); try { setIndex(await invoke('graphStatus')); } catch (e) { setIndex({ status: 'ERROR', error: e.message }); } };
  return (
    <div className="row">
      <Info />
      <span>
        {line}
        {graph.connected ? <> <button type="button" className="link" disabled={!!busy} onClick={() => act('publishGraph')}>Publish now</button></> : null}
        {graph.connected && p?.ok ? <> · <button type="button" className="link" disabled={index?.status === 'checking'} onClick={check}>Check search index</button></> : null}
        {index && index.status !== 'checking' ? ` · ${index.status}${index.error ? `: ${index.error}` : ''}` : ''}
      </span>
    </div>
  );
}

function labelling(l) {
  if (!l) return '';
  if (l.by === 'rules') return ` Evidence labelled by rules${l.note ? ` (${l.note})` : ''}.`;
  return ` Evidence labelled by ${l.by}${l.note ? ` (${l.note})` : ''}; outcomes come from rules in code, not the model.`;
}

export default function CaseView({ state, act, busy, onEdit }) {
  const [hovered, setHovered] = useState(null);
  const [open, setOpen] = useState(null);
  const { case: c, scan, decision } = state;
  const rows = sortRows(decision.rows);
  return (
    <>
      <Hero state={state} act={act} busy={busy} onEdit={onEdit} />
      {rows.length ? (
        <div className="body">
          <RadiusMap provider={c.provider} version={c.version} rows={rows} hovered={hovered} onHover={setHovered}
            onPick={(name) => setOpen((o) => (o === name ? null : name))} />
          <Teams rows={rows} state={state} act={act} busy={busy} hovered={hovered} onHover={setHovered} open={open} setOpen={setOpen} />
        </div>
      ) : null}
      {!rows.length && !scan ? (
        <div className="card how">
          <div><b>Find</b><span>Unwind searches Jira and Confluence for teams that mention {c.provider}, reading only what you can read.</span></div>
          <div><b>Ask once</b><span>Only teams with no usable answer get a question: a Jira task with a deadline.</span></div>
          <div><b>Remember</b><span>Each answer is stored with its versions, environments and fields, and reused only where it still applies.</span></div>
        </div>
      ) : null}
      <div className="notes">
        {scan ? (
          <div className="row"><Info /><span>Scanned {dateTime(scan.scannedAt)} for {(scan.terms || []).join(', ')}, as you: {scan.coverage.map(coverageText).join(' · ')}. Not found isn't the same as not used.{labelling(scan.labelling)}</span></div>
        ) : rows.length ? (
          <div className="row"><Info /><span>Not scanned yet. Answers and open questions are shown; evidence appears after a scan, from issues and pages you can read.</span></div>
        ) : null}
        {scan && scan.coverage.some((x) => x.source === 'confluence' && x.status === 404) ? (
          <div className="row"><Info /><span>Confluence isn't installed on this site, so Unwind searched Jira only. When Confluence is added to the site and to Unwind's installation, scans include pages too.</span></div>
        ) : null}
        {(state.hidden || []).length ? (
          <div className="row"><Info /><span className="hidden-list">Hidden as not relevant:
            {state.hidden.map((h) => <button key={h.consumer} type="button" className="pillbtn" disabled={!!busy} onClick={() => act('restoreCandidate', { consumer: h.consumer })}>{h.consumer} · show again</button>)}
          </span></div>
        ) : null}
        <Rovo graph={state.graph} provider={c.provider} act={act} busy={busy} />
      </div>
    </>
  );
}
