import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Mount/unmount with an exit transition that can be interrupted.
 * State flips on the click (never waits for the animation); the element only unmounts once it has finished
 * closing AND is still meant to be closed, so reopening mid-exit turns the same element around.
 */
export function usePresence(open: boolean, exitMs = 250): { mounted: boolean; state: 'open' | 'closed' } {
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<'open' | 'closed'>('closed');
  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames: the element paints in its closed state first, so the transition has a start value.
      let b = 0;
      const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setState('open')); });
      return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
    }
    setState('closed');
    const t = window.setTimeout(() => setMounted(false), reduced() ? 0 : exitMs);
    return () => window.clearTimeout(t);
  }, [open, exitMs]);
  return { mounted, state };
}

/** Counts a number up once when it first appears or changes (expressive verdict moment). Honors reduced motion. */
export function useCountUp(target: number, ms = 700): number {
  const [v, setV] = useState(reduced() ? target : 0);
  const from = useRef(reduced() ? target : 0);
  useEffect(() => {
    if (reduced()) { setV(target); from.current = target; return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - t, 4); // ease-out quart, matches --ds-easing-out-quart's character
      const cur = Math.round(a + (target - a) * e);
      setV(cur);
      from.current = cur;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Keeps keyboard focus inside a dialog and returns it to the trigger on close (WCAG 2.4.3). */
export function useDialogFocus(open: boolean, ref: React.RefObject<HTMLElement>, onEscape: () => void) {
  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"]),select,textarea') ?? [])
      .filter((el) => !el.hasAttribute('hidden') && el.offsetParent !== null);
    const first = focusables()[0];
    (first ?? node)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onEscape(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); trigger?.focus?.({ preventScroll: true }); };
  }, [open, ref, onEscape]);
}
