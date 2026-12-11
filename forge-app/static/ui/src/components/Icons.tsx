import type { ReactNode } from 'react';

const base = { className: 'ma-icon', width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
const make = (d: ReactNode) => () => <svg {...base}>{d}</svg>;

export const IconRefresh = make(<><path d="M13.5 8a5.5 5.5 0 1 1-1.7-4" /><path d="M13.5 2.5V5H11" /></>);
export const IconCheck = make(<path d="M3 8.5l3.2 3L13 4.5" />);
export const IconAlert = make(<><path d="M8 2l6.5 11.5h-13L8 2z" /><path d="M8 6.5v3M8 11.5v.01" /></>);
export const IconInfo = make(<><circle cx="8" cy="8" r="6" /><path d="M8 7.5V11M8 5v.01" /></>);
export const IconChevron = make(<path d="M6 3.5L10.5 8 6 12.5" />);
export const IconLink = make(<><path d="M6.5 9.5l3-3" /><path d="M9 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1" /><path d="M7 11.5l-1 1A2.5 2.5 0 0 1 2.5 9l1-1" /></>);
export const IconUpload = make(<><path d="M8 11V3M5 6l3-3 3 3" /><path d="M2.5 11v2h11v-2" /></>);
export const IconClose = make(<path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />);
export const IconPlus = make(<path d="M8 3v10M3 8h10" />);
export const IconFile = make(<><path d="M4 1.5h5l3 3v10H4z" /><path d="M9 1.5v3h3" /></>);
export const IconPulse = make(<path d="M1.5 8.5h3l1.5-4 3 8 1.5-4h4" />);
export const IconSun = make(<><circle cx="8" cy="8" r="3" /><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" /></>);
export const IconMoon = make(<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z" />);
