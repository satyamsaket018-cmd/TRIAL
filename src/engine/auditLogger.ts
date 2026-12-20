import type { AuditEvent } from '../types/copilot';

// Deterministic lightweight non-cryptographic integrity digest for client-side audit chaining.
// Chains previous digest into the next entry so tampering with earlier entries breaks the chain.
export function computeAuditDigest(prevDigest: string, payload: string): string {
  const input = `${prevDigest}|${payload}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  return `FTR-${hex.slice(0, 10).toUpperCase()}`;
}

export function createAuditEvent(
  prevLog: AuditEvent[],
  params: {
    actor: AuditEvent['actor'];
    action: string;
    detail: string;
    stepId?: string;
    evidenceIds?: string[];
  }
): AuditEvent {
  const prevDigest = prevLog.length > 0 ? prevLog[prevLog.length - 1].digest : 'FTR-GENESIS000';
  const timestamp = new Date().toISOString();
  const id = `AUD-${String(prevLog.length + 1).padStart(4, '0')}`;
  const digest = computeAuditDigest(
    prevDigest,
    `${id}|${timestamp}|${params.actor}|${params.action}|${params.detail}|${(params.evidenceIds ?? []).join(',')}`
  );
  return {
    id,
    timestamp,
    actor: params.actor,
    action: params.action,
    detail: params.detail,
    stepId: params.stepId,
    evidenceIds: params.evidenceIds,
    digest,
  };
}

export function verifyAuditChain(log: AuditEvent[]): { valid: boolean; brokenAtIndex?: number } {
  let prevDigest = 'FTR-GENESIS000';
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    const expected = computeAuditDigest(
      prevDigest,
      `${e.id}|${e.timestamp}|${e.actor}|${e.action}|${e.detail}|${(e.evidenceIds ?? []).join(',')}`
    );
    if (expected !== e.digest) {
      return { valid: false, brokenAtIndex: i };
    }
    prevDigest = e.digest;
  }
  return { valid: true };
}
