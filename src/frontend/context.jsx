// Issue context (right-hand panel on every issue). Collapsed, Jira shows the status from contextStatus().
// Expanded: on a question issue, the answer form; on an issue that mentions a known API, what Unwind's
// memory says about it; on a case issue, a pointer to the full panel.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Button, Spinner, SectionMessage } from '@forge/react';
import { invoke, view } from '@forge/bridge';
import { QuestionView, Provider, Field } from './parts.jsx';

// Build step 5: a comment on this issue said a known API is in use. Only its author can register their team.
function Suggestion({ s, act, busy }) {
  const [f, setF] = useState({ consumer: s.consumer, versions: '', environments: 'prod', interfaces: '', note: '' });
  const set = (k) => (v) => setF((prev) => ({ ...prev, [k]: v }));
  if (!s.mine) {
    return <Text>A comment here says {s.consumer} uses {s.provider}. Only the person who wrote it can register their team.</Text>;
  }
  return (
    <SectionMessage appearance="discovery" title={`Register your team as a ${s.provider} consumer?`}>
      <Stack space="space.100">
        <Text>Your comment: “{s.snippet}”</Text>
        <Text>If you register, Unwind saves it as your team's answer with the scope below. The next change to {s.provider} reuses it only when the change falls inside that scope. Nothing is posted.</Text>
        <Field label="Team" value={f.consumer} onChange={set('consumer')} placeholder="Your team's name" />
        <Field label="Versions you use" value={f.versions} onChange={set('versions')} placeholder="e.g. v1 (or * for all)" />
        <Field label="Environments" value={f.environments} onChange={set('environments')} placeholder="e.g. prod" />
        <Field label="Fields or endpoints you use" value={f.interfaces} onChange={set('interfaces')} placeholder="e.g. customer_lookup (leave blank if you're not sure)" />
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy || !f.consumer.trim()} onClick={() => act('registerConsumer', { provider: s.provider, ...f })}>Register {f.consumer.trim() || 'team'}</Button>
          <Button appearance="subtle" isDisabled={busy} onClick={() => act('dismissSuggestion', { provider: s.provider })}>Don't register</Button>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}

function App() {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const load = () => invoke('getContext').then(setInfo).catch((e) => setError(String(e?.message || e)));
  useEffect(() => { load(); }, []);

  // The answer form calls the same resolver as the issue panel, then refreshes this view and asks Jira to
  // refetch the collapsed status.
  const act = async (name, payload = {}) => {
    setBusy(true); setError(null);
    try { await invoke(name, payload); await load(); view.refresh().catch(() => {}); } catch (e) { setError(String(e?.message || e)); }
    setBusy(false);
  };

  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!info) return <Spinner />;
  if (info.mode === 'question') return <QuestionView state={info} act={act} busy={busy} />;
  if (info.mode === 'case') {
    return <Text>This issue is an Unwind case for {info.case.provider}. Open the "Who depends on this?" panel for evidence, questions and the decision.</Text>;
  }
  if (info.mode === 'mentions') {
    return (
      <Stack space="space.200">
        {(info.suggestions || []).map((s) => <Suggestion key={s.provider} s={s} act={act} busy={busy} />)}
        {info.providers.map((p) => <Provider key={p.provider} p={p} recordsUrl={info.recordsUrl} />)}
      </Stack>
    );
  }
  return <Text>This issue doesn't mention an API that Unwind knows about.</Text>;
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
