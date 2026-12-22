// One Custom UI bundle for two modules: the Jira issue panel ("Who depends on this?") and the Apps → Unwind page.
// The module key from the Forge context picks the screen. On the Apps page, "/" is the overview and "/{slug}" is
// one API's detail view.
import React, { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import Dashboard from './Dashboard.jsx';
import ApiDetail from './ApiDetail.jsx';
import Panel from './panel/Panel.jsx';

const slugOf = (loc) => String(loc?.pathname || '').split('/').filter(Boolean).pop() || '';

function Records() {
  const [history, setHistory] = useState(null);
  const [slug, setSlug] = useState(null);

  useEffect(() => {
    let stop;
    view.createHistory().then((h) => {
      setHistory(h);
      setSlug(slugOf(h.location));
      stop = h.listen((loc) => setSlug(slugOf(loc)));
    }).catch(() => setSlug(''));
    return () => { if (typeof stop === 'function') stop(); };
  }, []);

  if (slug === null) return null;
  const go = (path) => (history ? history.push(path) : setSlug(path.replace(/^\//, '')));
  return slug ? <ApiDetail slug={slug} onBack={() => go('/')} /> : <Dashboard onOpen={(s) => go(`/${s}`)} />;
}

export default function App() {
  const [ctx, setCtx] = useState(null);
  useEffect(() => { view.getContext().then(setCtx).catch(() => setCtx({})); }, []);
  if (!ctx) return null;
  return ctx.moduleKey === 'unwind-panel' ? <Panel /> : <Records />;
}
