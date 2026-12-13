/** Automation action entry point (logic and tests live in src/automation/gateActionCore.ts). */
import { backend } from './services/backendClient';
import { verifyChain } from './services/auditLedgerService';
import { shipDecision } from './gate/shipGate';
import { handleAutomationGate } from './automation/gateActionCore';

export const gate = (payload: { issueKey?: unknown }) =>
  handleAutomationGate(payload, { state: (k) => backend.issueState(k), ledger: (k) => verifyChain(k), decide: shipDecision });
