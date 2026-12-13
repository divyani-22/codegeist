/**
 * Pure SHA-256 hash-chain primitives for the ModelAudit audit ledger (no Forge imports, so they are unit-testable).
 * entryHash = SHA-256(index|timestamp|issueKey|actor|eventType|payloadHash|prevHash). Each entry commits to its
 * predecessor, so changing, removing or reordering any stored entry breaks verification from that point on.
 */
import { createHash } from 'node:crypto';

export const GENESIS_HASH = '0'.repeat(64);

export type LedgerEventType =
  | 'DIAGNOSTIC_RUN'
  | 'SLA_BREACH_DETECTED'
  | 'HUMAN_APPROVAL_REQUESTED'
  | 'REMEDIATION_APPROVED'
  | 'SUBTASKS_CREATED'
  | 'CONFLUENCE_UPDATED';

export interface LedgerEntry {
  index: number;
  timestamp: string;
  issueKey: string;
  actor: string;
  eventType: LedgerEventType;
  payloadHash: string;
  prevHash: string;
  entryHash: string;
}

export interface ChainVerification {
  valid: boolean;
  entryCount: number;
  headHash: string;
  verifiedAt: string;
  /** Index of the first entry that failed verification, when invalid. */
  brokenAt?: number;
  reason?: string;
}

export const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/** Deterministic JSON (sorted keys) so the same payload always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

export const hashPayload = (payload: unknown) => sha256(canonicalJson(payload));

export function computeEntryHash(e: Omit<LedgerEntry, 'entryHash'>): string {
  return sha256([e.index, e.timestamp, e.issueKey, e.actor, e.eventType, e.payloadHash, e.prevHash].join('|'));
}

export function buildEntry(
  chain: readonly LedgerEntry[],
  input: { issueKey: string; actor: string; eventType: LedgerEventType; payload: unknown; timestamp?: string },
): LedgerEntry {
  const prev = chain[chain.length - 1];
  const base = {
    index: chain.length,
    timestamp: input.timestamp ?? new Date().toISOString(),
    issueKey: input.issueKey,
    actor: input.actor,
    eventType: input.eventType,
    payloadHash: hashPayload(input.payload),
    prevHash: prev ? prev.entryHash : GENESIS_HASH,
  };
  return { ...base, entryHash: computeEntryHash(base) };
}

export function verifyEntries(chain: readonly LedgerEntry[], now: () => string = () => new Date().toISOString()): ChainVerification {
  const verifiedAt = now();
  let prev = GENESIS_HASH;
  for (let i = 0; i < chain.length; i++) {
    const e = chain[i];
    const fail = (reason: string): ChainVerification => ({ valid: false, entryCount: chain.length, headHash: prev, verifiedAt, brokenAt: i, reason });
    if (e.index !== i) return fail('entry index out of sequence');
    if (e.prevHash !== prev) return fail('previous-hash link broken');
    if (computeEntryHash(e) !== e.entryHash) return fail('entry content does not match its hash');
    prev = e.entryHash;
  }
  return { valid: true, entryCount: chain.length, headHash: prev, verifiedAt };
}

/** `a94f…3c12` style display form for a 64-char hash. */
export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 4)}...${h.slice(-4)}` : h);

export interface TamperDrillResult {
  /** False only when there was nothing to tamper with (empty chain). */
  ran: boolean;
  tamperedIndex?: number;
  /** The verifier flagged the tampered copy. */
  detected: boolean;
  brokenAt?: number;
  reason?: string;
  /** The untouched chain still verifies, so the alarm is caused by the edit and not by pre-existing damage. */
  originalValid: boolean;
}

/**
 * Read-only drill: copies the chain, flips the actor on one entry in memory, and runs the verifier on the copy.
 * The stored ledger is never modified. Used to show a reviewer that tampering is detected and where.
 */
export function tamperDrill(chain: readonly LedgerEntry[], index?: number): TamperDrillResult {
  const originalValid = verifyEntries(chain).valid;
  if (chain.length === 0) return { ran: false, detected: false, originalValid };
  const at = Math.min(Math.max(index ?? Math.floor(chain.length / 2), 0), chain.length - 1);
  const copy = chain.map((e, i) => (i === at ? { ...e, actor: `${e.actor} (edited)` } : { ...e }));
  const v = verifyEntries(copy);
  return { ran: true, tamperedIndex: at, detected: !v.valid, brokenAt: v.brokenAt, reason: v.reason, originalValid };
}
