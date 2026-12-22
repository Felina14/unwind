// The "Who depends on this?" issue panel. Three modes from the resolver: setup, case review, answering a question.
import React, { useCallback, useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import Setup from './Setup.jsx';
import CaseView from './CaseView.jsx';
import Question from './Question.jsx';
import './panel.css';

// The collapsed issue-context status is fetched once per page load; these change it, so ask Jira to refetch.
const STATUS_CHANGING = new Set(['saveCase', 'sendQuestions', 'answerQuestion']);

export default function Panel() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(null); // the action running, so its own button shows the spinner
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);

  const act = useCallback(async (name, payload = {}) => {
    setBusy(name); setError(null);
    try {
      const r = await invoke(name, payload);
      setState(r.state || r);
      if (STATUS_CHANGING.has(name)) view.refresh?.()?.catch?.(() => {});
      return true;
    } catch (e) {
      setError(String(e?.message || e));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => { act('getState'); }, [act]);

  if (!state) {
    return (
      <div className="uw">
        {error ? <div className="banner err"><span><b>Unwind couldn't load this issue</b>{error}</span></div> : <><div className="skel" /><div className="skel light" /></>}
      </div>
    );
  }

  return (
    <div className="uw">
      {error ? (
        <div className="banner err" role="alert">
          <span><b>That didn't work</b>{error}</span>
        </div>
      ) : null}
      {state.mode === 'setup' ? <Setup busy={busy} onSave={(f) => act('saveCase', f)} /> : null}
      {state.mode === 'case' && editing ? (
        <Setup busy={busy} initial={state.case} onCancel={() => setEditing(false)}
          onSave={async (f) => { if (await act('saveCase', f)) setEditing(false); }} />
      ) : null}
      {state.mode === 'case' && !editing ? <CaseView state={state} act={act} busy={busy && busy !== 'getState' ? busy : null} onEdit={() => setEditing(true)} /> : null}
      {state.mode === 'question' ? <Question state={state} act={act} busy={busy && busy !== 'getState' ? busy : null} /> : null}
    </div>
  );
}
