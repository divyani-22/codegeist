/** kvs-backed audit ledger: one hash chain per Jira issue (see auditLedgerCore for the format). */
import { kvs } from '@forge/kvs';
import {
  buildEntry, hashPayload, tamperDrill, verifyEntries,
  type ChainVerification, type LedgerEntry, type LedgerEventType,
} from './auditLedgerCore';

export type { ChainVerification, LedgerEntry, LedgerEventType };

const MAX_ENTRIES = 500; // a hard cap keeps one issue's chain inside the kvs value-size limit
const key = (issueKey: string) => `ledger:${issueKey.toUpperCase()}`;

export async function getChain(issueKey: string): Promise<LedgerEntry[]> {
  return (await kvs.get<LedgerEntry[]>(key(issueKey))) ?? [];
}

export interface AppendInput {
  issueKey: string;
  actor: string;
  eventType: LedgerEventType;
  payload: unknown;
}

/**
 * Appends an entry unless an identical event (same type + same payload hash) is already the latest of its kind.
 * That makes it safe to call from every panel refresh: re-reading the same agent state never duplicates entries.
 */
export async function appendEntry(input: AppendInput): Promise<LedgerEntry | null> {
  const chain = await getChain(input.issueKey);
  const ph = hashPayload(input.payload);
  const lastOfKind = [...chain].reverse().find((e) => e.eventType === input.eventType);
  if (lastOfKind && lastOfKind.payloadHash === ph) return null;
  if (chain.length >= MAX_ENTRIES) return null;
  const entry = buildEntry(chain, { ...input, issueKey: input.issueKey.toUpperCase() });
  await kvs.set(key(input.issueKey), [...chain, entry]);
  return entry;
}

export async function verifyChain(issueKey: string): Promise<ChainVerification> {
  return verifyEntries(await getChain(issueKey));
}

export async function ledgerView(issueKey: string) {
  const chain = await getChain(issueKey);
  return { entries: chain.slice(-50), verification: verifyEntries(chain) };
}

interface StateLike {
  issueKey: string;
  state: string;
  report: { report_id: string; model_name: string; model_version: string; generated_at: string; sla_breaches: number; health: { score: number }; sla_checks: { name: string; passed: boolean }[] } | null;
  decision?: string | null;
  actions: { action: string; ok: boolean }[];
}

/**
 * Mirrors what the agent's issue state shows into the ledger. Events are derived from observed state (never
 * invented) and appends are idempotent, so it is safe to call on every read.
 */
export async function recordFromState(st: StateLike, actor: string): Promise<void> {
  const r = st.report;
  if (!r) return;
  const base = { reportId: r.report_id, model: `${r.model_name} ${r.model_version}` };
  const k = st.issueKey;
  await appendEntry({ issueKey: k, actor: 'ModelAudit', eventType: 'DIAGNOSTIC_RUN', payload: { ...base, generatedAt: r.generated_at, health: r.health.score } });
  if (r.sla_breaches > 0) {
    await appendEntry({ issueKey: k, actor: 'ModelAudit', eventType: 'SLA_BREACH_DETECTED', payload: { ...base, breaches: r.sla_checks.filter((c) => !c.passed).map((c) => c.name) } });
  }
  if (st.state === 'input-required') {
    await appendEntry({ issueKey: k, actor: 'ModelAudit', eventType: 'HUMAN_APPROVAL_REQUESTED', payload: base });
  }
  if (st.decision) {
    await appendEntry({ issueKey: k, actor, eventType: 'REMEDIATION_APPROVED', payload: { ...base, decision: st.decision } });
  }
  if (st.state === 'completed') {
    const done = (re: RegExp) => st.actions.filter((a) => a.ok && re.test(a.action)).map((a) => a.action);
    const sub = done(/subtask/i);
    const conf = done(/confluence/i);
    if (sub.length) await appendEntry({ issueKey: k, actor: 'ModelAudit', eventType: 'SUBTASKS_CREATED', payload: { ...base, actions: sub } });
    if (conf.length) await appendEntry({ issueKey: k, actor: 'ModelAudit', eventType: 'CONFLUENCE_UPDATED', payload: { ...base, actions: conf } });
  }
}

/** Read-only: tampers with an in-memory copy and reports whether verification catches it. */
export async function ledgerDrill(issueKey: string) {
  return tamperDrill(await getChain(issueKey));
}
