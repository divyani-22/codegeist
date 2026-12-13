/**
 * Confluence page-updated trigger: when a Model Card page is edited, its SLA thresholds or "previous stable version"
 * may have changed, so the open incident's diagnosis can be stale. We leave one short comment on that incident,
 * at most once per 30 minutes per issue (people save often). We never re-run the analysis ourselves: a person decides.
 *
 * Contract (Forge docs, avi:confluence:updated:page): payload { eventType, content: { id, type, status, title, ... } }.
 * Pure logic; dependencies are injected.
 */
import type { BadgeResponse } from '../byline/bylineCore';

export interface PageEvent {
  eventType?: string;
  selfGenerated?: boolean; // true when this app caused the event (it appends changelog rows to Model Cards)
  content?: { id?: string; type?: string; status?: string; title?: string };
}
export interface PageDeps {
  now(): number;
  badge(modelName: string): Promise<BadgeResponse>;
  lastNotified(issueKey: string): Promise<number | null>;
  markNotified(issueKey: string, at: number): Promise<void>;
  comment(issueKey: string, text: string): Promise<void>;
}
export type PageResult = { action: 'skipped' | 'commented' | 'error'; reason?: string };

export const DEBOUNCE_MS = 30 * 60_000;
const MODEL_CARD = /Model Card:\s*([A-Za-z0-9_-]+)\s+(v\d+(?:\.\d+){0,2})/i; // same rule as parseTitle (a test keeps them equal)
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

export async function handlePageUpdated(event: PageEvent | null | undefined, deps: PageDeps): Promise<PageResult> {
  if (event?.selfGenerated === true) return { action: 'skipped', reason: 'edit made by this app' };
  const c = event?.content;
  if (event?.eventType !== 'avi:confluence:updated:page' || c?.type !== 'page' || c.status !== 'current') {
    return { action: 'skipped', reason: 'not an update of a published page' };
  }
  const m = (c.title ?? '').match(MODEL_CARD);
  if (!m) return { action: 'skipped', reason: 'not a Model Card' };
  try {
    const badge = await deps.badge(m[1]);
    const key = badge.issueKey ?? '';
    if (!badge.found || !ISSUE_KEY.test(key)) return { action: 'skipped', reason: 'no incident for this model' };
    if (badge.property?.state === 'completed') return { action: 'skipped', reason: 'incident already resolved' };
    const now = deps.now();
    const last = await deps.lastNotified(key);
    if (last !== null && now - last < DEBOUNCE_MS) return { action: 'skipped', reason: 'recently notified' };
    await deps.comment(
      key,
      `ModelAudit: the Model Card "${c.title}" was edited after this incident was diagnosed. Its thresholds may have changed, so re-run the diagnosis before approving a remediation.`,
    );
    await deps.markNotified(key, now);
    return { action: 'commented' };
  } catch {
    return { action: 'error', reason: 'could not complete; no comment posted' };
  }
}
