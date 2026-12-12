/** Confluence byline for Model Card pages: "ModelAudit: critical 41/100". Pure logic; dependencies are injected. */

export interface BadgeProperty {
  severity: string; healthScore: number; slaBreaches: number; model: string; state: string; decision: string; topCause: string;
}
export interface BadgeResponse { found: boolean; issueKey?: string | null; property?: BadgeProperty }
export interface BylineProps { title: string; tooltip: string }

/** `null` means the page is not a Model Card. */
export function bylineProps(badge: BadgeResponse | null): BylineProps {
  if (!badge) return { title: 'ModelAudit', tooltip: 'This page is not a Model Card, so ModelAudit has nothing to show.' };
  if (!badge.found || !badge.property) {
    return { title: 'ModelAudit: no analysis yet', tooltip: 'Assign an ML incident ticket to ModelAudit to analyse this model.' };
  }
  const p = badge.property;
  const where = badge.issueKey ? ` Latest incident: ${badge.issueKey}.` : '';
  return {
    title: `ModelAudit: ${p.severity} ${p.healthScore}/100`,
    tooltip: `${p.model}: ${p.slaBreaches} SLA breach(es). ${p.topCause}.${where} Summary only; open the issue for the evidence.`,
  };
}

export interface BylineDeps {
  pageTitle(contentId: string): Promise<string>;
  badge(modelName: string): Promise<BadgeResponse>;
}

/** Same rule as parseTitle in services/modelCardParser (a test keeps them equal); inlined so this file has no runtime imports. */
const modelNameOf = (title: string) => title.match(/Model Card:\s*([A-Za-z0-9_-]+)\s+(v\d+(?:\.\d+){0,2})/i)?.[1] ?? title;

const CONTENT_ID = /^\d{1,20}$/;

export const _modelNameOf = modelNameOf;

export async function handleByline(payload: { extension?: { content?: { id?: string } } }, deps: BylineDeps): Promise<BylineProps> {
  const id = payload?.extension?.content?.id ?? '';
  if (!CONTENT_ID.test(id)) return bylineProps(null);
  try {
    const title = await deps.pageTitle(id);
    if (!/^Model Card:/i.test(title)) return bylineProps(null);
    return bylineProps(await deps.badge(modelNameOf(title)));
  } catch {
    return { title: 'ModelAudit: unavailable', tooltip: 'ModelAudit could not be reached right now.' };
  }
}
