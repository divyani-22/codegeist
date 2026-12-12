/** Teamwork Graph connector entry points (logic and tests live in src/graph/connectorCore.ts). */
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';
import { backend } from './services/backendClient';
import { handleConnectionChange, syncModels, type ConnectionChange, type ConnectorDeps } from './graph/connectorCore';

const CONN_KEY = 'graph-connection-id';

const deps: ConnectorDeps = {
  saveConnection: async (id) => { await kvs.set(CONN_KEY, id); },
  clearConnection: async () => { await kvs.delete(CONN_KEY); },
  connection: async () => ((await kvs.get<string>(CONN_KEY)) ?? null),
  models: async () => (await backend.models()).models,
  siteUrl: async () => {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    if (!res.ok) throw new Error(`serverInfo ${res.status}`);
    return ((await res.json()) as { baseUrl: string }).baseUrl;
  },
  setObjects: async (objects, connectionId) => (await graph.setObjects({ objects: objects as never, connectionId })) as never,
  nextSequence: async () => Date.now(),
};

export const onConnectionChange = (change: ConnectionChange) => handleConnectionChange(change, deps);

/** Hourly refresh so the Graph follows new diagnoses; does nothing until an admin has connected the connector. */
export const scheduledSync = async () => {
  try {
    await syncModels(deps);
  } catch {
    console.error('ModelAudit graph sync failed');
  }
};
