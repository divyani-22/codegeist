import api, { route } from '@forge/api';
import type { SlaThresholds } from '../types/diagnostics';

export interface ModelCardPage {
  pageId: string;
  title: string;
  url: string;
  modelName: string;
  modelVersion: string;
  sla: SlaThresholds;
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const strip = (s: string) => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function num(t: string): number | null {
  const m = t.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const v = parseFloat(m[0]);
  return t.includes('%') ? v / 100 : v;
}
/** Fractions: "0.90" stays, "90%" -> 0.9, bare "2" -> 0.02. */
function frac(t: string): number | null {
  const v = num(t);
  if (v === null) return null;
  return v > 1 && !t.includes('%') ? v / 100 : v;
}

/** Mirror of agent-backend/app/atlassian/modelcard.py: reads key/value rows from a Model Card's SLA table. */
export function parseModelCard(html: string): SlaThresholds {
  const kv = new Map<string, string>();
  for (const row of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => strip(m[1]));
    if (cells.length >= 2) kv.set(cells[0].toLowerCase().replace(/[^a-z ]/g, '').trim(), cells[1]);
  }
  return {
    min_precision: frac(kv.get('min precision') ?? '') ?? 0.9,
    max_psi: num(kv.get('max psi') ?? '') ?? 0.2,
    max_null_rate: frac(kv.get('max null rate') ?? '') ?? 0.02,
    owner: kv.get('owner') || null,
    previous_stable_version: kv.get('previous stable version') || null,
  };
}

export function parseTitle(title: string): { modelName: string; modelVersion: string } {
  const m = title.match(/Model Card:\s*([A-Za-z0-9_-]+)\s+(v\d+(?:\.\d+){0,2})/i);
  return { modelName: m?.[1] ?? title, modelVersion: m?.[2] ?? '' };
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
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&expand=body.storage&limit=50`);
  const d = await ok<ContentResult>(res, 'Search Model Cards');
  const base = d._links?.base ?? '';
  return d.results.filter((r) => /^Model Card:/i.test(r.title)).map((r) => toCard(r, base));
}

/** The Model Card whose model name appears in the ticket text (case-insensitive). */
export function matchCard(cards: ModelCardPage[], text: string): ModelCardPage | undefined {
  const t = text.toLowerCase();
  return cards.find((c) => c.modelName && t.includes(c.modelName.toLowerCase()));
}

export async function pickSpaceKey(): Promise<string> {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?type=global&status=current&limit=25`);
  const d = await ok<{ results: { key: string; name: string }[] }>(res, 'List spaces');
  if (!d.results.length) throw new Error('No Confluence space available to create the Model Card in');
  return d.results[0].key;
}

export async function findPageByTitle(spaceKey: string, title: string): Promise<{ id: string; url: string } | undefined> {
  const cql = `type = page AND space = "${spaceKey.replace(/"/g, '')}" AND title = "${title.replace(/"/g, '')}"`;
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&limit=1`);
  const d = await ok<ContentResult>(res, 'Find page');
  const r = d.results[0];
  return r ? { id: r.id, url: (d._links?.base ?? '') + (r._links?.webui ?? '') } : undefined;
}

export async function createPage(spaceKey: string, title: string, storageHtml: string): Promise<{ id: string; url: string }> {
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/content`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ type: 'page', title, space: { key: spaceKey }, body: { storage: { value: storageHtml, representation: 'storage' } } }),
  });
  const d = await ok<{ id: string; _links: { base: string; webui: string } }>(res, 'Create Model Card');
  return { id: d.id, url: d._links.base + d._links.webui };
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
