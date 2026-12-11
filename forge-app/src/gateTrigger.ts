/** Web-trigger entry point for the CI ship gate (logic and tests live in src/gate/shipGate.ts). */
import { backend } from './services/backendClient';
import { verifyChain } from './services/auditLedgerService';
import { handleGate } from './gate/shipGate';

export const gate = (req: { queryParameters?: Record<string, string[] | undefined> }) =>
  handleGate(req, { state: (k) => backend.issueState(k), ledger: (k) => verifyChain(k) });
