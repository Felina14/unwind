// Teamwork Graph connector: publishes Unwind's owner answers as one Document per provider, so Rovo
// Search and Chat can retrieve them. Connector mode only (an app can't also query the TWG API).
import { kvs } from '@forge/kvs';
import { getAppContext } from '@forge/api';
import { graph } from '@forge/teamwork-graph';
import * as L from './ledger.js';
import { buildProviderDocument, docIdFor, recordSlug } from './graphdoc.js';
import { siteUrl } from './evidence.js';

const CONN_KEY = 'twg:connection';
const pubKey = (provider) => `twg:pub:${String(provider).toLowerCase()}`;
const OBJECT_TYPE = 'atlassian:document';

// graph:connector datasource.onConnectionChange. An org admin creates the connection in
// Atlassian Administration → (org) → Connectors → Add connector → Unwind dependency records. Deleting it makes
// Atlassian remove the connection's data; we only forget the id.
export async function onConnectionChange(event) {
  const { action, connectionId, name } = event || {};
  console.log('[unwind] TWG connection change', JSON.stringify({ action, connectionId, name }));
  if (action === 'DELETED') await kvs.delete(CONN_KEY);
  else if (connectionId) await kvs.set(CONN_KEY, { connectionId, name, at: new Date().toISOString() });
  return { success: true };
}

// The record's own page (jira:globalPage), so Rovo's citation opens the record, not a Jira issue.
// URL shape: {site}/jira/apps/{appId}/{environmentId}/{slug}. Null if the context isn't available.
export function recordUrl(site, provider) {
  try {
    const { appAri, environmentAri } = getAppContext();
    if (!site || !appAri?.appId || !environmentAri?.environmentId) return null;
    return `${site}/jira/apps/${appAri.appId}/${environmentAri.environmentId}/${recordSlug(provider)}`;
  } catch (e) {
    console.error('[unwind] no app context for record URL', e?.message);
    return null;
  }
}

export const getConnection = () => kvs.get(CONN_KEY);
export const getPublication = (provider) => kvs.get(pubKey(provider));

// Rebuilds and republishes the provider's document from current (non-superseded) answers.
// Never throws: a publish failure must not lose the owner's answer. The outcome is stored and shown.
export async function publishProvider(provider) {
  const at = new Date().toISOString();
  const record = (r) => kvs.set(pubKey(provider), { provider, at, ...r }).then(() => ({ provider, at, ...r }));
  try {
    const conn = await getConnection();
    if (!conn?.connectionId) return record({ ok: false, error: 'not_connected' });
    const site = await siteUrl();
    const doc = buildProviderDocument(provider, await L.listAssertions(), { site, recordUrl: recordUrl(site, provider) });
    if (!doc) return record({ ok: false, error: 'no_answers' });

    const res = await graph.setObjects({ objects: [doc], connectionId: conn.connectionId });
    const rejected = res?.results?.rejected || [];
    if (!res?.success || rejected.length) {
      // A call can succeed overall and still reject the item: treat both as failures.
      const error = res?.error || rejected.flatMap((x) => (x.errors || []).map((e) => e.message)).join('; ') || 'rejected';
      console.error('[unwind] TWG setObjects failed', JSON.stringify({ provider, error, rejected }));
      return record({ ok: false, error, docId: doc.id });
    }
    return record({ ok: true, docId: doc.id, usn: doc.updateSequenceNumber, title: doc.displayName, url: doc.url });
  } catch (e) {
    console.error('[unwind] TWG publish error', provider, e?.message);
    return record({ ok: false, error: e?.message || String(e) });
  }
}

// INDEXED | NOT_INDEXED | UNKNOWN | UNSUPPORTED_ENTITY, or an error. Read-only.
export async function indexStatus(provider) {
  const conn = await getConnection();
  if (!conn?.connectionId) return { status: 'NOT_CONNECTED' };
  try {
    const r = await graph.getObjectIndexStatusByExternalId({ objectType: OBJECT_TYPE, externalId: docIdFor(provider), connectionId: conn.connectionId });
    return r.success ? { status: r.status, checkedAt: r.checkedAt, message: r.message } : { status: 'ERROR', error: r.error };
  } catch (e) {
    return { status: 'ERROR', error: e?.message || String(e) };
  }
}
