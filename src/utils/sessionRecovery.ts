import type { InterruptedSessionSnapshot, TransferRole } from '../types/transfer';

const STORAGE_PREFIX = 'droplink-session-recovery:';

function getKey(role: TransferRole): string {
  return `${STORAGE_PREFIX}${role}`;
}

export function saveActiveSessionSnapshot(snapshot: InterruptedSessionSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(getKey(snapshot.role), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function clearSessionSnapshot(role: TransferRole): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getKey(role));
  } catch {
    // Ignore storage restrictions
  }
}

export function consumeInterruptedSession(role: TransferRole): InterruptedSessionSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(getKey(role));
    if (!raw) return null;
    window.sessionStorage.removeItem(getKey(role));

    const parsed = JSON.parse(raw) as Partial<InterruptedSessionSnapshot>;
    if (!parsed || parsed.role !== role) return null;

    // Ignore stale snapshots older than 30 minutes
    const ageMs = Date.now() - (typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0);
    if (ageMs > 30 * 60 * 1000) return null;

    return {
      role,
      code: typeof parsed.code === 'string' ? parsed.code : null,
      phase: typeof parsed.phase === 'string' ? parsed.phase : 'unknown',
      files: Array.isArray(parsed.files) ? parsed.files : [],
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : null,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}
