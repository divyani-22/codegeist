import type { ReactNode } from 'react';
import { IconLink } from './Icons';

let preview = false;
export const setPreviewMode = (v: boolean) => { preview = v; };

/** Inside Jira the iframe can't open tabs itself; Forge's router does it. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  if (!href || href === '#') return <span className="ma-muted">{children}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer"
      onClick={(e) => { if (!preview) { e.preventDefault(); void import('@forge/bridge').then((m) => m.router.open(href)); } }}>
      {children}
    </a>
  );
}

export const LinkIcon = IconLink;
