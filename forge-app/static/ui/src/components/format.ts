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

export const healthColor = (score: number) => (score >= 80 ? '#1f845a' : score >= 60 ? '#b38600' : '#c9372c');
export const toneColor = (t: Tone) => ({ critical: '#c9372c', warning: '#b38600', success: '#1f845a', info: '#0c66e4', neutral: '#626f86' })[t];
