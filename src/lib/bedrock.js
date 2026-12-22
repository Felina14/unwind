// Amazon Bedrock (first-party Nova models only) for evidence labelling. Signs Converse calls with SigV4
// and sends them through Forge's fetch (egress declared in manifest.yml). Never throws: any failure
// returns { labels: null, ... } and the caller keeps the rules classifier's labels (text.js classify()).
import { fetch, getAppContext } from '@forge/api';
import { kvs } from '@forge/kvs';
import { SignatureV4 } from '@smithy/signature-v4';
import { Sha256 } from '@aws-crypto/sha256-js';
import { buildConverseRequest, parseConverseResponse, pickSnippets } from './nova.js';

const REGION = 'us-east-1';
const MODELS = [
  { id: 'us.amazon.nova-2-lite-v1:0', name: 'Amazon Nova 2 Lite' }, // primary (cross-region inference profile)
  { id: 'amazon.nova-pro-v1:0', name: 'Amazon Nova Pro' }, // fallback
];
const DEFAULT_DAILY_CAP = 40; // Converse calls per day across the site; override with UNWIND_NOVA_DAILY_CAP
const MIN_TIME_LEFT_MS = 6000; // don't start a call the resolver can't wait for (UI resolvers get 25 s)

const dayKey = () => `nova:calls:${new Date().toISOString().slice(0, 10)}`;

function credentials() {
  // Trim: a value set from the clipboard can carry a trailing newline, which breaks the SigV4 signature.
  const accessKeyId = (process.env.UNWIND_AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.UNWIND_AWS_SECRET_ACCESS_KEY || '').trim();
  return accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : null;
}

function timeLeft() {
  try { return getAppContext().invocationRemainingTimeInMillis(); } catch { return 20000; }
}

// Counts a call against today's cap. Not atomic: two scans at once may each pass at cap-1. Good enough
// for a spend guard; the AWS budget alarm is the backstop.
async function takeFromDailyCap() {
  const cap = Number(process.env.UNWIND_NOVA_DAILY_CAP || DEFAULT_DAILY_CAP);
  const key = dayKey();
  const used = Number((await kvs.get(key)) || 0);
  if (used >= cap) return false;
  await kvs.set(key, used + 1, { ttl: { value: 2, unit: 'DAYS' } });
  return true;
}

async function converse(modelId, request, creds, timeoutMs) {
  const host = `bedrock-runtime.${REGION}.amazonaws.com`;
  const path = `/model/${encodeURIComponent(modelId)}/converse`;
  const body = JSON.stringify(request);
  const signer = new SignatureV4({ service: 'bedrock', region: REGION, credentials: creds, sha256: Sha256 });
  const signed = await signer.sign({ method: 'POST', protocol: 'https:', hostname: host, path, headers: { host, 'content-type': 'application/json', accept: 'application/json' }, body });
  const { host: _omit, ...headers } = signed.headers; // fetch sets Host itself

  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timeout after ${timeoutMs} ms`)), timeoutMs); });
  try {
    const res = await Promise.race([fetch(`https://${host}${path}`, { method: 'POST', headers, body }), timeout]);
    const text = await Promise.race([res.text(), timeout]);
    if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

// Returns { labels: Map|null, model, note, sent }. `note` says why the rules labels were kept.
export async function labelEvidence(provider, items) {
  const sent = pickSnippets(items).length;
  if (!sent) return { labels: null, model: null, note: 'nothing to label', sent };
  const creds = credentials();
  if (!creds) return { labels: null, model: null, note: 'Nova not configured', sent };

  const request = buildConverseRequest(provider, items);
  const errors = [];
  for (const m of MODELS) {
    const left = timeLeft();
    if (left < MIN_TIME_LEFT_MS) { errors.push(`${m.name}: no time left`); break; }
    if (!(await takeFromDailyCap())) return { labels: null, model: null, note: 'daily Nova limit reached', sent };
    const started = Date.now();
    try {
      const resp = await converse(m.id, request, creds, Math.min(15000, left - 4000));
      const labels = parseConverseResponse(resp, sent);
      if (!labels || !labels.size) throw new Error('no usable report_candidates tool call');
      console.log('[unwind] nova labelled', JSON.stringify({ model: m.id, sent, labelled: labels.size, ms: Date.now() - started, usage: resp.usage }));
      return { labels, model: m.name, note: labels.size < sent ? `${sent - labels.size} of ${sent} kept the rules label` : null, sent };
    } catch (e) {
      errors.push(`${m.name}: ${e?.message || e}`);
      console.error('[unwind] nova call failed', m.id, e?.message);
    }
  }
  return { labels: null, model: null, note: `Nova unavailable (${errors.join('; ').slice(0, 300)})`, sent };
}
