/** Quando o bloqueio volta a pedir: depois de 60 s fora do app (como no Android). */
export const LOCK_AFTER_MS = 60_000

export function shouldLock(enabled: boolean, leftAt: number | null, now: number): boolean {
  return enabled && leftAt != null && now - leftAt >= LOCK_AFTER_MS
}
