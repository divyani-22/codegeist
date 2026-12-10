import api from '@forge/api';
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Jira/Confluence calls normally run as the invoking user. Remote MCP clients can call an action without a
 * user context, so those actions run through `withAppFallback`, which retries the same work as the app.
 */
const asAppStore = new AsyncLocalStorage<boolean>();

export const actor = () => (asAppStore.getStore() ? api.asApp() : api.asUser());

export async function withAppFallback<T>(fn: () => Promise<T>): Promise<{ result: T; principal: 'user' | 'app' }> {
  try {
    return { result: await fn(), principal: 'user' };
  } catch {
    return { result: await asAppStore.run(true, fn), principal: 'app' };
  }
}
