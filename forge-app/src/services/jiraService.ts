import type api from '@forge/api';
import { route } from '@forge/api';
import { actor } from './principal';

export interface JiraIssue {
  key: string;
  id: string;
  summary: string;
  description: string;
  projectKey: string;
  projectId: string;
  labels: string[];
}

export function adfDoc(...paragraphs: (string | { text: string; href?: string }[])[]) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((p) => ({
      type: 'paragraph',
      content: (typeof p === 'string' ? [{ text: p }] : p).map((n) => ({
        type: 'text',
        text: n.text,
        ...('href' in n && n.href ? { marks: [{ type: 'link', attrs: { href: n.href } }] } : {}),
      })),
    })),
  };
}

function adfToText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === 'text') return n.text ?? '';
  return (n.content ?? []).map(adfToText).join(' ');
}

async function ok<T>(res: Awaited<ReturnType<ReturnType<typeof api.asUser>['requestJira']>>, what: string): Promise<T> {
  if (!res.ok) throw new Error(`${what} failed (${res.status})`);
  return (await res.json()) as T;
}

export async function getIssue(key: string): Promise<JiraIssue> {
  const res = await actor().requestJira(route`/rest/api/3/issue/${key}?fields=summary,description,project,labels`);
  const d = await ok<{ key: string; id: string; fields: any }>(res, 'Read issue');
  return {
    key: d.key,
    id: d.id,
    summary: d.fields.summary ?? '',
    description: adfToText(d.fields.description),
    projectKey: d.fields.project?.key ?? '',
    projectId: d.fields.project?.id ?? '',
    labels: d.fields.labels ?? [],
  };
}

export interface IssueRef {
  key: string;
  summary: string;
}

/** Open issues in a project whose summary mentions the model name (project key comes from trusted context). */
export async function findOpenIssuesForModel(projectKey: string | null, modelName: string): Promise<IssueRef[]> {
  const safeModel = modelName.replace(/[^A-Za-z0-9 _.-]/g, ' ').trim();
  if (!safeModel) return [];
  const scope = projectKey ? `project = "${projectKey.replace(/"/g, '')}" AND ` : '';
  const jql = `${scope}statusCategory != Done AND summary ~ "${safeModel}" ORDER BY created DESC`;
  const res = await actor().requestJira(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=10`);
  const d = await ok<{ issues: { key: string; fields: { summary: string } }[] }>(res, 'Search issues');
  return d.issues.map((i) => ({ key: i.key, summary: i.fields.summary }));
}

export async function findIssuesByLabel(projectKey: string, label: string): Promise<IssueRef[]> {
  const jql = `project = "${projectKey.replace(/"/g, '')}" AND labels = "${label.replace(/"/g, '')}" ORDER BY created ASC`;
  const res = await actor().requestJira(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=50`);
  const d = await ok<{ issues: { key: string; fields: { summary: string } }[] }>(res, 'Search issues');
  return d.issues.map((i) => ({ key: i.key, summary: i.fields.summary }));
}

/** Prefer Bug, then Task, then the first non-subtask type the project offers. */
export async function pickIssueTypeId(projectKey: string): Promise<string> {
  const res = await actor().requestJira(route`/rest/api/3/project/${projectKey}`);
  const p = await ok<{ issueTypes: { id: string; name: string; subtask: boolean }[] }>(res, 'Read project');
  const types = p.issueTypes.filter((t) => !t.subtask);
  const t = types.find((x) => x.name === 'Bug') ?? types.find((x) => x.name === 'Task') ?? types[0];
  if (!t) throw new Error('Project has no usable issue type');
  return t.id;
}

export async function createIssue(projectKey: string, issueTypeId: string, summary: string, description: ReturnType<typeof adfDoc>, labels: string[]) {
  const res = await actor().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields: { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary, description, labels } }),
  });
  return ok<{ key: string; id: string }>(res, 'Create issue');
}

export async function addRemoteLink(key: string, url: string, title: string) {
  const res = await actor().requestJira(route`/rest/api/3/issue/${key}/remotelink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ object: { url, title } }),
  });
  if (!res.ok) throw new Error(`Link issue failed (${res.status})`);
}

/** Keys of the most recent issues in a project (used to total the audit ledger for the status bar). */
export async function listProjectIssueKeys(projectKey: string): Promise<string[]> {
  const jql = `project = "${projectKey.replace(/"/g, '')}" ORDER BY created DESC`;
  const res = await actor().requestJira(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=50`);
  const d = await ok<{ issues: { key: string }[] }>(res, 'List issues');
  return d.issues.map((i) => i.key);
}
