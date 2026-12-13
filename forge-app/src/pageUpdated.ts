/** Confluence page-updated trigger entry point (logic and tests live in src/confluence/pageUpdatedCore.ts). */
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { backend } from './services/backendClient';
import { handlePageUpdated, type PageEvent } from './confluence/pageUpdatedCore';

const nkey = (issue: string) => `card-edit-notified:${issue}`;

export const run = (event: PageEvent) =>
  handlePageUpdated(event, {
    now: () => Date.now(),
    badge: (name) => backend.modelBadge(name),
    lastNotified: async (k) => (await kvs.get<number>(nkey(k))) ?? null,
    markNotified: async (k, at) => { await kvs.set(nkey(k), at); },
    comment: async (key, text) => {
      const body = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
      const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) throw new Error(`comment ${res.status}`);
    },
  });
