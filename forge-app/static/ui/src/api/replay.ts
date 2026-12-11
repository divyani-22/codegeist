/** Public replay build (`VITE_REPLAY=1`): bundled recorded sample results, no network calls to an agent. */
export const IS_REPLAY = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_REPLAY === '1';

export const shouldCallAgent = (replay: boolean) => !replay;

export function previewBarText(replay: boolean, agentUrl: string | undefined): string {
  if (replay) {
    return 'Public replay: recorded sample results from three synthetic scenarios, shown in the real ModelAudit UI. Not connected to Jira or a live agent. Nothing you click changes any data.';
  }
  return `Local preview (data from ${agentUrl ?? 'the local agent or bundled fixtures'}).`;
}
