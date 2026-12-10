import { route } from '@forge/api';
import { actor } from './principal';
import type { SlaThresholds } from '../types/diagnostics';
import { parseModelCard, parseTitle } from './modelCardParser';

export { parseModelCard, parseTitle };

export interface ModelCardPage {
  pageId: string;
  title: string;
  url: string;
  modelName: string;
  modelVersion: string;
  sla: SlaThresholds;
}

async function ok<T>(res: { ok: boolean; status: number; json(): Promise<unknown> }, what: string): Promise<T> {
  if (!res.ok) throw new Error(`${what} failed (${res.status})`);
  return (await res.json()) as T;
}

interface ContentResult {
  results: { id: string; title: string; body?: { storage?: { value: string } }; _links?: { webui?: string } }[];
  _links?: { base?: string };
}

function toCard(r: ContentResult['results'][number], base: string): ModelCardPage {
  const { modelName, modelVersion } = parseTitle(r.title);
  return {
    pageId: r.id,
    title: r.title,
    url: base + (r._links?.webui ?? ''),
    modelName,
    modelVersion,
    sla: parseModelCard(r.body?.storage?.value ?? ''),
  };
}

export async function searchModelCards(): Promise<ModelCardPage[]> {
  const cql = 'type = page AND title ~ "Model Card"';
  const res = await actor().requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&expand=body.storage&limit=50`);
  const d = await ok<ContentResult>(res, 'Search Model Cards');
  const base = d._links?.base ?? '';
  return d.results.filter((r) => /^Model Card:/i.test(r.title)).map((r) => toCard(r, base));
}

/** The Model Card whose model name appears in the ticket text (case-insensitive). */
export function matchCard(cards: ModelCardPage[], text: string): ModelCardPage | undefined {
  const t = text.toLowerCase();
  return cards.find((c) => c.modelName && t.includes(c.modelName.toLowerCase()));
}

export class ConfluenceError extends Error {
  constructor(public status: number, what: string) {
    super(`${what} failed (${status})`);
  }
}

/**
 * Spaces to try for the Model Cards, discovered at run time (never a hardcoded key): global spaces first,
 * then the user's personal space. Uses the v2 API with the v1 API as fallback.
 */
export async function listCandidateSpaceKeys(): Promise<string[]> {
  const keys: string[] = [];
  const add = (list: { key: string }[] | undefined) => list?.forEach((x) => x.key && !keys.includes(x.key) && keys.push(x.key));
  for (const type of ['global', 'personal']) {
    try {
      const res = await actor().requestConfluence(route`/wiki/api/v2/spaces?type=${type}&status=current&limit=25`);
      if (res.ok) add(((await res.json()) as { results: { key: string }[] }).results);
      else throw new ConfluenceError(res.status, 'List spaces (v2)');
    } catch {
      const res = await actor().requestConfluence(route`/wiki/rest/api/space?type=${type}&limit=25`);
      if (res.ok) add(((await res.json()) as { results: { key: string }[] }).results);
    }
  }
  if (!keys.length) throw new Error('No Confluence space is visible to you. Create a space (or ask for access to one) and try again.');
  return keys.slice(0, 10);
}

/** Idempotency check across every space the user can see: the title is what identifies a seeded card. */
export async function findPageByTitle(title: string): Promise<{ id: string; url: string } | undefined> {
  const cql = `type = page AND title = "${title.replace(/["\\]/g, '')}"`;
  const res = await actor().requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&limit=1`);
  const d = await ok<ContentResult>(res, 'Find page');
  const r = d.results[0];
  return r ? { id: r.id, url: (d._links?.base ?? '') + (r._links?.webui ?? '') } : undefined;
}

async function spaceIdForKey(spaceKey: string): Promise<string> {
  const res = await actor().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}&limit=1`);
  if (!res.ok) throw new ConfluenceError(res.status, 'Look up space');
  const d = (await res.json()) as { results: { id: string }[] };
  if (!d.results[0]) throw new ConfluenceError(404, 'Look up space');
  return d.results[0].id;
}

/** Creates a page with the v2 API (the v1 create endpoint now answers 410 Gone). */
async function createPage(spaceKey: string, title: string, storageHtml: string): Promise<{ id: string; url: string }> {
  const spaceId = await spaceIdForKey(spaceKey);
  const res = await actor().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ spaceId, status: 'current', title, body: { representation: 'storage', value: storageHtml } }),
  });
  if (!res.ok) throw new ConfluenceError(res.status, 'Create Model Card');
  const d = (await res.json()) as { id: string; _links?: { base?: string; webui?: string } };
  return { id: d.id, url: (d._links?.base ?? '') + (d._links?.webui ?? '') };
}

/** Tries each candidate space until one lets this user add pages (403/404 = no permission, try the next). */
export async function createPageInFirstWritableSpace(
  spaceKeys: string[], title: string, storageHtml: string,
): Promise<{ id: string; url: string; spaceKey: string }> {
  for (const key of spaceKeys) {
    try {
      return { ...(await createPage(key, title, storageHtml)), spaceKey: key };
    } catch (e) {
      if (e instanceof ConfluenceError && (e.status === 403 || e.status === 404)) continue;
      throw e;
    }
  }
  throw new Error('You do not have permission to add pages in any Confluence space you can see. Ask a space admin for the "Add pages" permission, or create your own space.');
}

export interface ModelCardSpec {
  modelName: string;
  version: string;
  subtitle: string;
  sla: { minPrecision: string; maxPsi: string; maxNull: string; owner: string; previous: string; lastTrained: string };
  features: [string, string, string][];
  versions: [string, string, string][];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const table = (head: string[], rows: string[][]) =>
  `<table><tbody><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>` +
  rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') +
  '</tbody></table>';

export function modelCardHtml(s: ModelCardSpec): string {
  const sla: [string, string][] = [
    ['Min Precision', s.sla.minPrecision],
    ['Max PSI', s.sla.maxPsi],
    ['Max Null Rate', s.sla.maxNull],
    ['Owner', s.sla.owner],
    ['Previous Stable Version', s.sla.previous],
    ['Last Training Date', s.sla.lastTrained],
  ];
  return (
    `<p>${esc(s.modelName)} ${esc(s.version)} — ${esc(s.subtitle)}. ModelAudit reads the thresholds below when diagnosing incidents; ` +
    `edit a value here and the next diagnosis uses it.</p>` +
    `<h2>SLA thresholds</h2><table><tbody>${sla.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>` +
    `<h2>Feature schema</h2>${table(['Feature', 'Type', 'Description'], s.features)}` +
    `<h2>Version history</h2>${table(['Version', 'Date', 'Notes'], s.versions)}` +
    `<h2>ModelAudit changelog</h2>${table(['Time (UTC)', 'Event', 'Details'], [])}`
  );
}
