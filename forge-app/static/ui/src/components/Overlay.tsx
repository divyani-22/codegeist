import { useId, useRef, type ReactNode } from 'react';
import { IconClose } from './Icons';
import { useDialogFocus, usePresence } from './motion';

/** Side panel (Atlassian panel motion). Stays mounted while it animates out; reopening mid-exit reverses it. */
export function Drawer({ open, title, subtitle, onClose, children }: { open: boolean; title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  const { mounted, state } = usePresence(open, 250);
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  useDialogFocus(open && mounted, ref, onClose);
  if (!mounted) return null;
  return (
    <div className="ma-overlay" data-state={state} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={ref} className="ma-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="ma-drawer__head">
          <div className="ma-grow"><h2 id={titleId}>{title}</h2>{subtitle && <div className="ma-caption">{subtitle}</div>}</div>
          <button className="ma-btn ma-btn--subtle ma-btn--icon" onClick={onClose} aria-label="Close"><IconClose /></button>
        </div>
        <div className="ma-drawer__body">{children}</div>
      </aside>
    </div>
  );
}

/** Confirmation dialog (Atlassian modal motion: scale 95 to 100 with the blanket fading in). */
export function Modal({ open, title, onClose, children, footer, dismissable = true }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; footer: ReactNode; dismissable?: boolean;
}) {
  const { mounted, state } = usePresence(open, 250);
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(open && mounted, ref, () => dismissable && onClose());
  if (!mounted) return null;
  return (
    <div className="ma-overlay ma-overlay--center" data-state={state} onMouseDown={(e) => e.target === e.currentTarget && dismissable && onClose()}>
      <div ref={ref} className="ma-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="ma-modal__head"><h2 id={titleId}>{title}</h2></div>
        <div className="ma-modal__body">{children}</div>
        <div className="ma-modal__foot">{footer}</div>
      </div>
    </div>
  );
}
