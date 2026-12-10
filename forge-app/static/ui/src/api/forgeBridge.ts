/**
 * Single entry point for talking to the Forge resolver.
 *  - Inside Jira: uses @forge/bridge (`view.getContext`, `invoke`).
 *  - Outside Jira (`npm run dev`): "preview mode" — serves data from the local FastAPI agent when it is
 *    reachable (VITE_AGENT_URL, run with ALLOW_INSECURE_DEV) and otherwise from bundled fixtures that were
 *    produced by the same Python engine, so the UI can be inspected and polished in a plain browser.
 */
import { previewInvoke } from './preview';

export type ViewKind = 'issuePanel' | 'projectPage' | 'confluenceAbout' | 'dashboardGadget';

export interface BridgeContext {
  mode: 'forge' | 'preview';
  kind: ViewKind;
  issueKey?: string;
  projectKey?: string;
}

export interface Bridge {
  context: BridgeContext;
  call<T>(resolver: string, payload?: Record<string, unknown>): Promise<T>;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export async function getBridge(): Promise<Bridge> {
  try {
    // Imported lazily: @forge/bridge throws at load time when not running inside Jira.
    const { invoke, view } = await import('@forge/bridge');
    const ctx = (await withTimeout(view.getContext(), 1500)) as {
      moduleKey?: string;
      extension?: { type?: string; moduleKey?: string; issue?: { key?: string }; project?: { key?: string } };
    };
    const type = ctx.extension?.type ?? '';
    const moduleKey = ctx.moduleKey ?? ctx.extension?.moduleKey ?? '';
    return {
      context: {
        mode: 'forge',
        kind: type.includes('dashboardGadget') || moduleKey === 'model-audit-fleet-gadget' ? 'dashboardGadget'
          : type.startsWith('confluence') ? 'confluenceAbout' : type.includes('projectPage') ? 'projectPage' : 'issuePanel',
        issueKey: ctx.extension?.issue?.key,
        projectKey: ctx.extension?.project?.key,
      },
      call: async <T,>(resolver: string, payload?: Record<string, unknown>) => (await invoke(resolver, payload)) as T,
    };
  } catch {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    const kind: ViewKind = v === 'gadget' ? 'dashboardGadget' : v === 'project' ? 'projectPage' : v === 'confluence' ? 'confluenceAbout' : 'issuePanel';
    return {
      context: { mode: 'preview', kind, issueKey: params.get('issue') ?? 'ML-1', projectKey: 'ML' },
      call: <T,>(resolver: string, payload?: Record<string, unknown>) => previewInvoke<T>(resolver, payload ?? {}),
    };
  }
}
