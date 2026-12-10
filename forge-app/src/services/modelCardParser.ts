import type { SlaThresholds } from '../types/diagnostics';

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
