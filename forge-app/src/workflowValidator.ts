/** Workflow-validator entry point (logic and tests live in src/workflow/validatorCore.ts). */
import api, { route } from '@forge/api';
import { handleValidator, type ModelAuditProperty } from './workflow/validatorCore';

export const validate = (payload: { issue?: { key?: string; id?: string } }) =>
  handleValidator(payload, {
    getProperty: async (ref): Promise<ModelAuditProperty | null> => {
      const res = await api.asApp().requestJira(route`/rest/api/3/issue/${ref}/properties/modelaudit`);
      if (res.status === 404) return null; // not an ML incident
      if (!res.ok) throw new Error(`jira ${res.status}`);
      return ((await res.json()) as { value?: ModelAuditProperty }).value ?? null;
    },
  });
