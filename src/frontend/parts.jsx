// Shared UI parts: the issue panel (index.jsx) and the issue context (context.jsx) both show the answer form.
import React, { useState } from 'react';
import { Stack, Inline, Heading, Text, Strong, Lozenge, Link, Button, Textfield, Label, SectionMessage, UserPicker, CheckboxGroup } from '@forge/react';
import { unknownFields } from '../lib/rules.js';

export function Field({ label, value, onChange, placeholder }) {
  return (
    <Stack space="space.050">
      <Label labelFor={label}>{label}</Label>
      {/* Uncontrolled: UI Kit delivers change events asynchronously, so a controlled value made fast typing
          keep only the last character. */}
      <Textfield id={label} defaultValue={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Stack>
  );
}

const STATUS_TEXT = { dependent: 'We depend on it', not_dependent: "We don't depend on it", unsure: 'Not sure' };
const split = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const norm = (x) => String(x || '').trim().toLowerCase();

// The answer form. The fields this change touches are tick boxes (none ticked), and other fields go in an empty
// box: a pre-filled box let people type after the text and save "export_statuscustomer_profile".
function AnswerForm({ q, initial, knownFields, act, busy, change, onCancel }) {
  const changed = q.interfaces || [];
  const startFields = initial?.scope?.interfaces || [];
  const [f, setF] = useState({
    versions: (initial?.scope?.versions || []).join(', ') || q.version || '',
    environments: (initial?.scope?.environments || []).join(', ') || 'prod',
    note: initial?.note || '',
  });
  const [ticked, setTicked] = useState(startFields.filter((x) => changed.some((c) => norm(c) === norm(x))));
  const [other, setOther] = useState(startFields.filter((x) => !changed.some((c) => norm(c) === norm(x))).join(', '));
  const set = (k) => (v) => setF((prev) => ({ ...prev, [k]: v }));
  const interfaces = [...ticked, ...split(other)];
  const unknown = unknownFields(split(other), [...(knownFields || []), ...changed]);
  const send = (status) => act('answerQuestion', { status, ...f, interfaces: interfaces.join(', '), ...(change ? { change: true } : {}) });
  return (
    <Stack space="space.150">
      <Field label="Versions you use" value={f.versions} onChange={set('versions')} placeholder="e.g. v1 (or * for all)" />
      <Field label="Environments" value={f.environments} onChange={set('environments')} placeholder="e.g. prod" />
      {changed.length > 0 && (
        <Stack space="space.050">
          <Label labelFor="changed-fields">This change touches: which of these do you use?</Label>
          <CheckboxGroup name="changed-fields" options={changed.map((x) => ({ label: x, value: x }))} defaultValue={ticked} onChange={setTicked} />
        </Stack>
      )}
      <Field label={changed.length ? 'Other fields or endpoints you use' : 'Fields or endpoints you use'} value={other} onChange={setOther}
        placeholder="Comma-separated, e.g. customer_lookup" />
      <Text>{changed.length ? 'Tick or list every field you use.' : 'List every field you use.'} Leave blank if you're not sure; we'll ask again when a specific field changes. A "We don't" answer covers every field.</Text>
      {unknown.length > 0 && (
        <SectionMessage appearance="warning">
          <Text>{unknown.map((x) => `"${x}"`).join(', ')} {unknown.length === 1 ? "isn't a field" : "aren't fields"} Unwind has seen for {q.provider}. Typo? Separate fields with commas. A new field is fine too.</Text>
        </SectionMessage>
      )}
      <Field label="Note (what job, how often)" value={f.note} onChange={set('note')} placeholder="e.g. monthly reconciliation job" />
      <Inline space="space.100">
        <Button appearance="danger" isDisabled={busy} onClick={() => send('dependent')}>We depend on it</Button>
        <Button appearance="primary" isDisabled={busy} onClick={() => send('not_dependent')}>We don't</Button>
        <Button isDisabled={busy} onClick={() => send('unsure')}>Not sure</Button>
        {onCancel ? <Button appearance="subtle" isDisabled={busy} onClick={onCancel}>Cancel</Button> : null}
      </Inline>
    </Stack>
  );
}

export function QuestionView({ state, act, busy }) {
  const q = state.question;
  const [delegateTo, setDelegateTo] = useState(null);
  const [changing, setChanging] = useState(false);
  const a = state.answer;
  const scope = (x) => (x && x.length ? x.join(', ') : '*');
  const fieldsText = (x) => { const l = (x || []).filter((f) => f && f !== '*'); return l.length ? l.join(', ') : 'not given'; };
  if (q.answeredAt) {
    if (changing && state.access?.canChange) {
      return (
        <Stack space="space.150">
          <Heading size="small">Change your answer: does {q.consumer} depend on {q.provider}?</Heading>
          <Text>Your new answer replaces the current one for later changes. The current answer stays in Unwind's history, marked as replaced, so the record shows what changed and when.</Text>
          <AnswerForm q={q} initial={a} knownFields={state.knownFields} act={async (n, p) => { await act(n, p); setChanging(false); }} busy={busy} change onCancel={() => setChanging(false)} />
        </Stack>
      );
    }
    return (
      <Stack space="space.100">
        {state.refused ? <SectionMessage appearance="warning"><Text>Your change wasn't saved: only the question's assignee can change this answer.</Text></SectionMessage> : null}
        <SectionMessage appearance="success" title={q.changedAt ? 'Answered (changed)' : 'Answered'}>
          <Text>Thanks. Your answer is saved and will be reused for later changes to {q.provider} when it still applies.</Text>
          {a ? <Text><Strong>{STATUS_TEXT[a.status] || a.status}</Strong> · versions {scope(a.scope.versions)} · environments {scope(a.scope.environments)} · fields {fieldsText(a.scope.interfaces)}{a.note ? ` · ${a.note}` : ''}</Text> : null}
        </SectionMessage>
        {q.task?.state === 'left' ? <SectionMessage appearance="information" title="This task is still open in Jira"><Text>Your answer is saved. Unwind didn't move {q.questionKey} to done: {q.task.reason}. Close it by hand when your workflow allows.</Text></SectionMessage> : null}
        {state.access?.canChange ? <Inline><Button appearance="subtle" isDisabled={busy} onClick={() => setChanging(true)}>Change my answer</Button></Inline> : null}
      </Stack>
    );
  }
  // Only the assignee answers; the server enforces the same rule. Unassigned questions are open to anyone.
  if (state.access && !state.access.canAnswer) {
    return (
      <Stack space="space.150">
        <Heading size="small">Does {q.consumer} depend on {q.provider}?</Heading>
        <SectionMessage appearance="information" title={`Assigned to ${state.access.assignee || 'someone else'}`}>
          <Text>Only the assignee can answer this question, so the answer comes from the team that owns {q.consumer}. If it should go to you, ask them to pass it on, or reassign the issue in Jira.</Text>
        </SectionMessage>
      </Stack>
    );
  }
  return (
    <Stack space="space.150">
      {state.refused ? <SectionMessage appearance="warning"><Text>Your answer wasn't saved: this question is now assigned to someone else.</Text></SectionMessage> : null}
      <Heading size="small">Does {q.consumer} depend on {q.provider}?</Heading>
      <Text>Asked by {q.caseKey}. Your answer is saved with the scope below and reused for a later change only when that change falls inside it. Be as specific as you can; use * for all versions or all environments.</Text>
      <AnswerForm q={q} knownFields={state.knownFields} act={act} busy={busy} />
      <Stack space="space.050">
        <Label labelFor="delegate">Not me: pass it to</Label>
        <UserPicker name="delegate" label="" onChange={(u) => setDelegateTo(u?.id)} />
        <Button isDisabled={busy || !delegateTo} onClick={() => act('answerQuestion', { status: 'delegate', delegateTo })}>Reassign question</Button>
      </Stack>
    </Stack>
  );
}


// What Unwind's memory says about a provider mentioned on an issue or page (issue context, Confluence byline).
const scopeText = (s = {}) => [s.versions, s.environments, s.interfaces].map((x) => (x && x.length ? x.join(', ') : '*')).join(' · ');
const slug = (p) => String(p).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function Team({ a, appearance, label }) {
  return (
    <Text>
      <Lozenge appearance={appearance}>{label}</Lozenge> <Strong>{a.consumer}</Strong> {a.scope ? scopeText(a.scope) : ''}{a.questionKey ? ` (${a.questionKey})` : ''}
    </Text>
  );
}

export function Provider({ p, recordsUrl, where = 'this issue' }) {
  return (
    <Stack space="space.075">
      <Text><Strong>{p.provider}</Strong>, mentioned on {where}. What owners have told Unwind:</Text>
      {p.depend.map((a) => <Team key={`d${a.consumer}`} a={a} appearance="removed" label="Depends" />)}
      {p.unanswered.map((a) => <Team key={`u${a.questionKey}`} a={a} appearance="inprogress" label="No answer yet" />)}
      {p.notDependent.map((a) => <Team key={`n${a.consumer}`} a={a} appearance="success" label="Doesn't depend" />)}
      {p.unsure.map((a) => <Team key={`s${a.consumer}`} a={a} appearance="moved" label="Not sure" />)}
      {!p.depend.length && !p.unanswered.length && !p.notDependent.length && !p.unsure.length && <Text>No answers yet.</Text>}
      <Text>Scope shown as versions · environments · fields. Teams nobody has asked are not listed; silence is unknown, never a yes.</Text>
      {recordsUrl && <Link href={`${recordsUrl}/${slug(p.provider)}`} openNewTab>Open the {p.provider} dependency record</Link>}
    </Stack>
  );
}

