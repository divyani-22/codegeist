/** Pure validation for the verify-the-fix resolver (no Forge imports, so it is unit-testable). */

export const MAX_TOTAL_BYTES = 4 * 1024 * 1024; // three CSVs travel in one invocation; keep the sum well inside Forge limits

export interface VerifyFixRequest {
  reference: string;
  production_before: string;
  production_after: string;
  model_name: string;
  model_version: string;
  min_precision: number;
  max_psi: number;
  max_null_rate: number;
}

export function parseVerifyFixRequest(p: Record<string, unknown>): VerifyFixRequest {
  for (const k of ['reference', 'production_before', 'production_after'] as const) {
    if (typeof p[k] !== 'string') throw new Error(`${k} CSV is required`);
  }
  const files = [p.reference, p.production_before, p.production_after] as string[];
  if (files.reduce((n, f) => n + f.length, 0) > MAX_TOTAL_BYTES) throw new Error('The three CSV files are too large together (limit 4 MB in total)');
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    reference: files[0], production_before: files[1], production_after: files[2],
    model_name: String(p.model_name ?? 'Uploaded model').slice(0, 80),
    model_version: String(p.model_version ?? 'custom').slice(0, 20),
    min_precision: num(p.min_precision, 0.9), max_psi: num(p.max_psi, 0.2), max_null_rate: num(p.max_null_rate, 0.02),
  };
}
