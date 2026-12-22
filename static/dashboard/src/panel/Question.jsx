// A question task: "Does <team> depend on <API>?". Only the assignee answers (the server enforces the same rule).
// The answer is saved with the versions, environments and fields given, and reused only where it still applies.
import React, { useEffect, useRef, useState } from 'react';
import { requestJira } from '@forge/bridge';
import { unknownFields } from '../../../../src/lib/rules.js';
import { ANSWER_TEXT, list, shortDate, openIssue, overdueDays, plural } from './model.js';

const norm = (x) => String(x || '').trim().toLowerCase();
const Spin = () => <span className="spin" aria-hidden="true" />;

function QHero({ q, label, tone = 'blue', children }) {
  const glow = { blue: 'rgba(59, 130, 246, 0.42)', green: 'rgba(18, 183, 106, 0.42)', amber: 'rgba(245, 158, 11, 0.42)' }[tone];
  const state = { blue: '#bfdbfe', green: '#6ee7b7', amber: '#fcd34d' }[tone];
  return (
    <section className="hero qhero" style={{ '--glow': glow, '--state': state }}>
      <div className="hero-top">
        <span className="state"><i />{label}</span>
        <span className="grow" />
        <span className="hchip">{q.provider}</span>
        {q.version ? <span className="hchip">{q.version}</span> : null}
        {(q.interfaces || []).length ? <span className="hchip">{q.interfaces.join(', ')}</span> : null}
      </div>
      <h2 className="headline">Does <span className="hl" style={{ color: '#ffffff' }}>{q.consumer}</span> <span className="mute">depend on</span> {q.provider}?</h2>
      {children}
    </section>
  );
}

function AnswerForm({ q, initial, knownFields, act, busy, change, onCancel }) {
  const changed = q.interfaces || [];
  const start = initial?.scope?.interfaces || [];
  const [versions, setVersions] = useState(list(initial?.scope?.versions).join(', ') || q.version || '');
  const [envs, setEnvs] = useState(list(initial?.scope?.environments).join(', ') || 'prod');
  const [note, setNote] = useState(initial?.note || '');
  const [ticked, setTicked] = useState(start.filter((x) => changed.some((c) => norm(c) === norm(x))));
  const [other, setOther] = useState(start.filter((x) => !changed.some((c) => norm(c) === norm(x)) && x !== '*').join(', '));
  const unknown = unknownFields(list(other), [...(knownFields || []), ...changed]);
  const send = (status) => act('answerQuestion', {
    // "We don't" means the team uses none of the API, so it covers every field: fields typed alongside it are ignored.
    status, versions, environments: envs, note, interfaces: status === 'not_dependent' ? '' : [...ticked, ...list(other)].join(', '), ...(change ? { change: true } : {}),
  });
  const toggle = (f) => setTicked((t) => (t.includes(f) ? t.filter((x) => x !== f) : [...t, f]));

  return (
    <div className="card form">
      <div className="two">
        <div className="field">
          <label htmlFor="uw-v">Versions you use</label>
          <input id="uw-v" className="input mono" value={versions} onChange={(e) => setVersions(e.target.value)} placeholder="v1, or * for all" />
        </div>
        <div className="field">
          <label htmlFor="uw-e">Environments</label>
          <input id="uw-e" className="input mono" value={envs} onChange={(e) => setEnvs(e.target.value)} placeholder="prod" />
        </div>
      </div>
      {changed.length ? (
        <div className="field">
          <span className="flabel">This change touches these fields. Which do you use?</span>
          <div className="checks">
            {changed.map((f) => (
              <label key={f} className="check"><input type="checkbox" checked={ticked.includes(f)} onChange={() => toggle(f)} />{f}</label>
            ))}
          </div>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="uw-f">{changed.length ? 'Other fields or endpoints you use' : 'Fields or endpoints you use'}</label>
        <input id="uw-f" className="input mono" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Type the fields you use, e.g. customer_lookup" spellCheck={false} />
        {/* The typo check takes the hint's place, so the form doesn't jump while someone types. */}
        {unknown.length ? (
          <span className="hint hint-warn" role="status">{unknown.map((x) => `"${x}"`).join(', ')} {unknown.length === 1 ? "isn't a field" : "aren't fields"} Unwind has seen for {q.provider}. A typo? Separate fields with commas. A new field is fine too.</span>
        ) : (
          <span className="hint">{changed.length ? 'Tick or list every field you use.' : 'List every field you use.'} Leave it blank if you're not sure; Unwind asks again when a specific field changes. "We don't" means none of {q.provider}, so it covers every field.</span>
        )}
      </div>
      <div className="field">
        <label htmlFor="uw-n">Note</label>
        <input id="uw-n" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What job uses it, and how often" />
      </div>
      <div className="answers">
        <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => send('dependent')}>{busy ? <Spin /> : null}We depend on it</button>
        <button type="button" className="btn btn-success" disabled={!!busy} onClick={() => send('not_dependent')}>We don't</button>
        <button type="button" className="btn btn-plain" disabled={!!busy} onClick={() => send('unsure')}>Not sure</button>
      </div>
      {onCancel ? <div><button type="button" className="btn btn-quiet" disabled={!!busy} onClick={onCancel}>Cancel</button></div> : null}
    </div>
  );
}

// "Not me": find a person and reassign the question to them.
function Delegate({ act, busy }) {
  const [text, setText] = useState('');
  const [people, setPeople] = useState([]);
  const [pick, setPick] = useState(null);
  const timer = useRef(null);
  useEffect(() => {
    clearTimeout(timer.current);
    if (pick || text.trim().length < 2) { setPeople([]); return undefined; }
    timer.current = setTimeout(async () => {
      try {
        const res = await requestJira(`/rest/api/3/user/search?query=${encodeURIComponent(text.trim())}&maxResults=8`);
        const users = res.ok ? await res.json() : [];
        setPeople(users.filter((u) => u.accountType === 'atlassian' && u.active !== false));
      } catch { setPeople([]); }
    }, 250);
    return () => clearTimeout(timer.current);
  }, [text, pick]);

  return (
    <div className="card form">
      <div><h2 style={{ fontSize: 15 }}>Not you?</h2><p className="lead" style={{ marginTop: 2 }}>Pass the question to the person who owns this team's use of the API.</p></div>
      <div className="two" style={{ alignItems: 'flex-end' }}>
        <div className="field who">
          <label htmlFor="uw-who">Reassign to</label>
          <input id="uw-who" className="input" value={pick ? pick.displayName : text} placeholder="Search people" autoComplete="off"
            onChange={(e) => { setPick(null); setText(e.target.value); }} />
          {people.length && !pick ? (
            <div className="who-list" role="listbox">
              {people.map((u) => (
                <button key={u.accountId} type="button" role="option" aria-selected="false" onClick={() => { setPick(u); setPeople([]); }}>
                  {u.avatarUrls?.['24x24'] ? <img src={u.avatarUrls['24x24']} alt="" /> : null}{u.displayName}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button type="button" className="btn btn-plain" disabled={!!busy || !pick} onClick={() => act('answerQuestion', { status: 'delegate', delegateTo: pick.accountId })}>Reassign question</button>
      </div>
    </div>
  );
}

export default function Question({ state, act, busy }) {
  const q = state.question;
  const a = state.answer;
  const [changing, setChanging] = useState(false);
  const scope = (x) => (list(x).length ? list(x).join(', ') : 'all');
  const fields = (x) => { const l = list(x).filter((f) => f !== '*'); return l.length ? l.join(', ') : 'not given'; };

  if (q.answeredAt) {
    if (changing && state.access?.canChange) {
      return (
        <>
          <QHero q={q} label="Change your answer" tone="amber">
            <p className="why">Your new answer replaces the current one for later changes. The current one stays in Unwind's history, marked as replaced.</p>
          </QHero>
          <div style={{ marginTop: 12 }}>
            <AnswerForm q={q} initial={a} knownFields={state.knownFields} busy={busy} change onCancel={() => setChanging(false)}
              act={async (n, p) => { await act(n, p); setChanging(false); }} />
          </div>
        </>
      );
    }
    return (
      <>
        {state.refused ? <div className="banner warn"><span>Your change wasn't saved: only the question's assignee can change this answer.</span></div> : null}
        <QHero q={q} label={q.changedAt ? 'Answered · changed' : 'Answered'} tone="green">
          <p className="why">{a ? <><b>"{ANSWER_TEXT[a.status] || a.status}"</b>, saved {shortDate(a.confirmedAt)}. </> : null}Unwind reuses this answer for later changes to {q.provider} only when they fall inside its scope.</p>
          {a ? (
            <div className="legend tab" style={{ marginTop: 14 }}>
              <span><b>versions</b>{scope(a.scope.versions)}</span>
              <span><b>environments</b>{scope(a.scope.environments)}</span>
              <span><b>fields</b>{fields(a.scope.interfaces)}</span>
              {a.note ? <span><b>note</b>{a.note}</span> : null}
            </div>
          ) : null}
          {state.access?.canChange ? <div className="acts"><button type="button" className="btn btn-ghost-dark" disabled={!!busy} onClick={() => setChanging(true)}>Change my answer</button></div> : null}
        </QHero>
        {q.task?.state === 'left' ? (
          <div className="banner info" style={{ marginTop: 12 }}><span><b>This task is still open in Jira</b>Your answer is saved. Unwind didn't move {q.questionKey} to done: {q.task.reason}. Close it by hand when your workflow allows.</span></div>
        ) : null}
      </>
    );
  }

  if (state.access && !state.access.canAnswer) {
    return (
      <QHero q={q} label={`Assigned to ${state.access.assignee || 'someone else'}`}>
        <p className="why">Only the assignee answers, so the answer comes from the team that owns {q.consumer}. If it should be you, ask them to pass it on or reassign the issue in Jira.</p>
      </QHero>
    );
  }

  return (
    <>
      {state.refused ? <div className="banner warn"><span>Your answer wasn't saved: this question is now assigned to someone else.</span></div> : null}
      <QHero q={q} label="Your answer is needed">
        <p className="why">
          Asked by <button type="button" className="link k" onClick={() => openIssue(q.caseKey)}>{q.caseKey}</button>{q.due ? (overdueDays(q.due) ? <>, <span className="over-dark">overdue · {plural(overdueDays(q.due), 'day')}</span></> : `, due ${shortDate(q.due)}`) : ''}.
          Your answer is saved with the scope you give and reused for a later change only when that change falls inside it. Use * for all versions or environments.
        </p>
      </QHero>
      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <AnswerForm q={q} knownFields={state.knownFields} act={act} busy={busy} />
        <Delegate act={act} busy={busy} />
      </div>
    </>
  );
}
