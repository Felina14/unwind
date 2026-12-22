// Confluence byline popup: what Unwind's memory says about the APIs this page mentions.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Text, Spinner, SectionMessage } from '@forge/react';
import { invoke } from '@forge/bridge';
import { Provider } from './parts.jsx';

function App() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { invoke('getPageContext').then(setInfo).catch((e) => setError(String(e?.message || e))); }, []);
  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!info) return <Spinner />;
  if (info.mode !== 'mentions') return <Text>This page doesn't mention an API that Unwind knows about.</Text>;
  return <Stack space="space.200">{info.providers.map((p) => <Provider key={p.provider} p={p} recordsUrl={info.recordsUrl} where="this page" />)}</Stack>;
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
