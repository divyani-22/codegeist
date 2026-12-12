/** Dynamic-properties function for the Model Card byline (logic and tests live in src/byline/bylineCore.ts). */
import { actor } from './services/principal';
import { route } from '@forge/api';
import { backend } from './services/backendClient';
import { handleByline } from './byline/bylineCore';

export const props = (payload: { extension?: { content?: { id?: string } } }) =>
  handleByline(payload, {
    pageTitle: async (id) => {
      const res = await actor().requestConfluence(route`/wiki/api/v2/pages/${id}`);
      if (!res.ok) throw new Error(`confluence ${res.status}`);
      return ((await res.json()) as { title?: string }).title ?? '';
    },
    badge: (name) => backend.modelBadge(name),
  });
