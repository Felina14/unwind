// Self-registration (build step 5). When someone comments on an ordinary issue that a known API is in current
// use ("our nightly job calls CustomerSync"), Unwind stores a suggestion. Only the comment's author can turn it
// into an answer, with one click and a scope; Unwind never comments or registers anyone on its own.
// Rules only (no model call): it runs on every comment on the site. Pure, so it is unit-tested.
import { findProviders } from './mentions.js';
import { classify, snippets, attributeConsumer, isSelfReference } from './text.js';

export const REG_LABEL = 'unwind-registered';
const UNWIND_LABELS = ['unwind-change', 'unwind-question', REG_LABEL];
const norm = (s) => String(s || '').trim().toLowerCase();
export const providerKey = (p) => norm(p).replace(/[^a-z0-9]+/g, '-');

// → [{ provider, consumer, snippet }] for every known provider the comment claims current use of.
// Skips Unwind's own case and question issues (answers belong in the question form there), comments that
// only mention the API historically or in passing, and teams that already have a current "depends" answer.
export function suggestFromComment({ registry, text, labels = [], projectName = '', assertions = [] }) {
  if (!registry?.size || !text) return [];
  if (labels.some((l) => UNWIND_LABELS.slice(0, 2).includes(l))) return [];
  const consumer = attributeConsumer({ labels, container: projectName });
  const out = [];
  for (const { provider } of findProviders(registry, text)) {
    if (isSelfReference(consumer, provider) || consumer === 'Unknown team') continue;
    const names = registry.get(norm(provider))?.names || [provider];
    const snips = snippets(text, names, 160);
    const current = snips.find((s) => classify(s) === 'current');
    if (!current) continue;
    const known = assertions.some((a) => !a.supersededBy && a.status === 'dependent'
      && norm(a.provider) === norm(provider) && norm(a.consumer) === norm(consumer));
    if (known) continue;
    out.push({ provider, consumer, snippet: current.slice(0, 400) });
  }
  return out;
}
