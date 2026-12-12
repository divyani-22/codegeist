/** Bitbucket merge-check entry point (logic and tests live in src/bitbucket/mergeCheckCore.ts). */
import api, { route } from '@forge/api';
import { handleMergeCheck, type PRCheckEvent } from './bitbucket/mergeCheckCore';
import { decideTransition, type ModelAuditProperty } from './workflow/validatorCore';

export const check = (event: PRCheckEvent) =>
  handleMergeCheck(event, {
    decide: decideTransition,
    pullRequest: async (e) => {
      const ws = encodeURIComponent(e.workspace.uuid);
      const repo = encodeURIComponent(e.repository.uuid);
      const res = await api.asApp().requestBitbucket(route`/2.0/repositories/${ws}/${repo}/pullrequests/${e.pullrequest.id}`);
      if (!res.ok) throw new Error(`bitbucket ${res.status}`);
      const pr = (await res.json()) as { title?: string; description?: string; source?: { branch?: { name?: string } } };
      return { title: pr.title ?? '', description: pr.description ?? '', branch: pr.source?.branch?.name ?? '' };
    },
    getProperty: async (key): Promise<ModelAuditProperty | null> => {
      const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}/properties/modelaudit`);
      if (res.status === 404) return null; // not a ModelAudit incident
      if (!res.ok) throw new Error(`jira ${res.status}`);
      return ((await res.json()) as { value?: ModelAuditProperty }).value ?? null;
    },
  });
