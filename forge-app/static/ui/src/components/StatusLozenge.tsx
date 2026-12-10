import type { Tone } from './format';

export function StatusLozenge({ tone, children }: { tone: Tone; children: string }) {
  return <span className={`ma-lozenge ${tone === 'neutral' ? '' : `ma-lozenge--${tone}`}`}>{children}</span>;
}
