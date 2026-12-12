/**
 * Teamwork Graph connector: every ML model ModelAudit monitors becomes an `atlassian:software-service` object, so
 * Rovo Search and Chat can find "which models are critical right now" with the rest of the work graph.
 *
 * Contract (Forge docs, graph:connector): onConnectionChange receives { action: CREATED|UPDATED|DELETED, name,
 * connectionId } and returns { success, message }. Atlassian deletes a deleted connection's data itself. The
 * connector has no auth provider and no admin form because all data lives inside Atlassian and the ModelAudit agent,
 * so objects are visible workspace-wide (ATLASSIAN_WORKSPACE). Only summary fields are sent: never training rows.
 * Pure logic; dependencies are injected so the tests need no Forge runtime.
 */

export interface ModelEntry {
  issueKey: string;
  property: {
    severity: string; healthScore: number; slaBreaches: number; incidentKind: string; model: string;
    state: string; decision: string; topCause: string; reportId: string; updatedAt: string;
  };
}

export interface ConnectionChange { action: 'CREATED' | 'UPDATED' | 'DELETED'; name: string; connectionId: string }
export interface SetObjectsResult { success: boolean; error?: string; results?: { rejected?: unknown[] } }

export interface ConnectorDeps {
  saveConnection(id: string): Promise<void>;
  clearConnection(): Promise<void>;
  connection(): Promise<string | null>;
  models(): Promise<ModelEntry[]>;
  siteUrl(): Promise<string>;
  setObjects(objects: unknown[], connectionId: string): Promise<SetObjectsResult>;
  nextSequence(): Promise<number>;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'model';
const validIso = (s: string) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : new Date().toISOString());

export function toServiceObject(e: ModelEntry, siteUrl: string, sequence: number) {
  const p = e.property;
  const stamp = validIso(p.updatedAt);
  const cause = p.topCause ? ` Cause: ${p.topCause}` : '';
  return {
    schemaVersion: '2.0',
    id: `modelaudit:${slug(p.model)}`,
    updateSequenceNumber: sequence,
    displayName: p.model.slice(0, 200) || 'Unnamed model',
    description: `ModelAudit: ${p.severity}, health ${p.healthScore}/100, ${p.slaBreaches} SLA breach(es). Incident ${e.issueKey} is ${p.state}.${cause}`.slice(0, 1000),
    url: `${siteUrl.replace(/\/+$/, '')}/browse/${encodeURIComponent(e.issueKey)}`,
    createdAt: stamp,
    lastUpdatedAt: stamp,
    permissions: [{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }],
    'atlassian:software-service': {
      tags: [p.severity, p.incidentKind].filter(Boolean),
      serviceType: 'ml-model',
    },
  };
}

export async function syncModels(deps: ConnectorDeps): Promise<{ synced: number; reason?: string }> {
  const connectionId = await deps.connection();
  if (!connectionId) return { synced: 0, reason: 'no connection' };
  const models = await deps.models();
  if (!models.length) return { synced: 0, reason: 'no models' };
  const [site, seq] = await Promise.all([deps.siteUrl(), deps.nextSequence()]);
  const res = await deps.setObjects(models.map((m) => toServiceObject(m, site, seq)), connectionId);
  if (!res.success || res.results?.rejected?.length) throw new Error('setObjects rejected');
  return { synced: models.length };
}

export async function handleConnectionChange(change: ConnectionChange, deps: ConnectorDeps): Promise<{ success: boolean; message: string }> {
  try {
    if (change.action === 'DELETED') {
      await deps.clearConnection();
    } else {
      await deps.saveConnection(change.connectionId);
      await syncModels(deps);
    }
    return { success: true, message: `Connection ${change.action} handled` };
  } catch {
    return { success: false, message: 'Connection change failed.' };
  }
}
