// What is changing: the API, the kind of change, version, environment and fields. Scope limits are tucked away.
import React, { useState } from 'react';

const csv = (x) => (Array.isArray(x) ? x.join(', ') : x || '');
const Chevron = () => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" /></svg>;

function Field({ id, label, hint, value, onChange, placeholder, mono, autoFocus }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className={`input${mono ? ' mono' : ''}`} value={value} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)} spellCheck={false} />
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export default function Setup({ initial, busy, onSave, onCancel }) {
  const [f, setF] = useState({
    provider: initial?.provider || '', aliases: csv(initial?.aliases), kind: initial?.kind || 'retire',
    version: initial?.version || '', environment: initial ? initial.environment || '' : 'prod',
    interfaces: csv(initial?.interfaces), projects: csv(initial?.projects), spaceKeys: csv(initial?.spaceKeys),
    questionProject: initial?.questionProject || '',
  });
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const submit = (e) => { e.preventDefault(); if (f.provider.trim() && !busy) onSave(f); };
  const limited = !!(f.projects || f.spaceKeys || f.questionProject);

  return (
    <>
    <section className="hero" style={{ '--glow': 'rgba(124, 58, 237, 0.5)', '--state': '#c4b5fd' }}>
      <div className="hero-top"><span className="state"><i />{initial ? 'Edit change' : 'New review'}</span></div>
      <h2 className="headline">{initial ? <>Edit <span className="mute">this change.</span></> : <>What is changing<span className="mute">?</span></>}</h2>
      <p className="why">Unwind finds teams that still depend on it, asks only the ones it has no answer from, and remembers every answer for the next change.</p>
    </section>
    <form className="card form" onSubmit={submit} style={{ marginTop: 12 }}>
      <Field id="uw-provider" label="Shared API or service" value={f.provider} onChange={set('provider')} placeholder="CustomerSync" autoFocus={!initial} />
      <div className="field">
        <span className="flabel" id="uw-kind">Kind of change</span>
        <div className="segctl" role="group" aria-labelledby="uw-kind">
          <button type="button" aria-pressed={f.kind === 'retire'} onClick={() => set('kind')('retire')}>Retire it</button>
          <button type="button" aria-pressed={f.kind === 'breaking'} onClick={() => set('kind')('breaking')}>Breaking change to fields</button>
        </div>
      </div>
      <div className="two">
        <Field id="uw-version" label="Version" value={f.version} onChange={set('version')} placeholder="v1" mono />
        <Field id="uw-env" label="Environment" value={f.environment} onChange={set('environment')} placeholder="prod" mono />
      </div>
      {f.kind === 'breaking' ? (
        <Field id="uw-fields" label="Fields or endpoints that change" value={f.interfaces} onChange={set('interfaces')} placeholder="export_status" mono
          hint="Comma-separated. Teams that use other fields only are cleared from their earlier answers." />
      ) : null}
      <Field id="uw-aliases" label="Other names it goes by" value={f.aliases} onChange={set('aliases')} placeholder="customer-sync, /v1/export" mono
        hint="Comma-separated. Unwind searches for these too." />
      <details className="more" open={limited}>
        <summary><Chevron />Limit where Unwind looks and asks</summary>
        <div>
          <div className="two">
            <Field id="uw-projects" label="Jira projects" value={f.projects} onChange={set('projects')} placeholder="All you can read" mono />
            <Field id="uw-spaces" label="Confluence spaces" value={f.spaceKeys} onChange={set('spaceKeys')} placeholder="All you can read" mono />
          </div>
          <Field id="uw-qproject" label="Project for questions" value={f.questionProject} onChange={set('questionProject')} placeholder="This issue's project" mono />
        </div>
      </details>
      <div className="acts" style={{ marginTop: 2 }}>
        <button type="submit" className="btn btn-primary" disabled={!f.provider.trim() || !!busy}>
          {busy ? <span className="spin" aria-hidden="true" /> : null}{initial ? 'Save changes' : 'Start review'}
        </button>
        {onCancel ? <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={onCancel}>Cancel</button> : null}
      </div>
    </form>
    </>
  );
}
