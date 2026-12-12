/** Live refresh, receiving side: decide whether a realtime event should make the issue panel reload. */
export function shouldRefresh(payload: unknown, busy: boolean): boolean {
  if (busy) return false; // our own action is in flight; its response updates the panel
  let p: unknown = payload;
  if (typeof p === 'string') {
    try { p = JSON.parse(p); } catch { return false; }
  }
  if (!p || typeof p !== 'object') return false;
  const o = p as { type?: unknown; state?: unknown };
  return o.type === 'state' && typeof o.state === 'string';
}
