import type { AgentState, Severity } from '../../../../src/types/diagnostics';

export type Tone = 'critical' | 'warning' | 'success' | 'info' | 'neutral';

export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export const pctPts = (x: number, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)} pts`;
export const n3 = (x: number | null | undefined) => (x === null || x === undefined ? '—' : x.toFixed(3));
export const pval = (p: number) => (p < 0.001 ? '< 0.001' : p.toFixed(3));

export function utcTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(11, 19) + ' UTC';
}
export function utcStamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

export const severityTone = (s: Severity | null): Tone => (s === 'critical' ? 'critical' : s === 'warning' ? 'warning' : s === 'healthy' ? 'success' : 'neutral');
export const severityLabel = (s: Severity | null) => (s === 'critical' ? 'Critical drift' : s === 'warning' ? 'Moderate drift' : s === 'healthy' ? 'Healthy' : 'Not checked');
export const statusLabel = (s: Severity) => (s === 'critical' ? 'Critical' : s === 'warning' ? 'Warning' : 'Healthy');

export function stateBadge(state: AgentState): { tone: Tone; label: string } {
  switch (state) {
    case 'working': case 'submitted': return { tone: 'info', label: 'Working' };
    case 'input-required': return { tone: 'warning', label: 'Input required' };
    case 'completed': return { tone: 'success', label: 'Completed' };
    case 'failed': return { tone: 'critical', label: 'Failed' };
    case 'canceled': return { tone: 'neutral', label: 'Canceled' };
    default: return { tone: 'neutral', label: 'Not run' };
  }
}

/** Token colours (resolve in light and dark). Use in `style`, never in SVG presentation attributes. */
export const healthColor = (score: number) => (score >= 80 ? 'var(--ds-chart-success)' : score >= 60 ? 'var(--ds-chart-warning)' : 'var(--ds-chart-danger)');
export const toneColor = (t: Tone) => ({ critical: 'var(--ds-icon-danger)', warning: 'var(--ds-icon-warning)', success: 'var(--ds-icon-success)', info: 'var(--ds-icon-brand)', neutral: 'var(--ds-icon-subtle)' })[t];
/** Text-safe variant (4.5:1 on surfaces in both themes). */
export const healthText = (score: number) => (score >= 80 ? 'var(--ds-text-success)' : score >= 60 ? 'var(--ds-text-warning)' : 'var(--ds-text-danger)');
