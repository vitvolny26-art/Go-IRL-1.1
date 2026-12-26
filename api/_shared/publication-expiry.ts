export const DELETE_RETRY_LIMIT = 3;
export const DELETE_RETRY_DELAYS_MS = [5 * 60_000, 15 * 60_000, 60 * 60_000] as const;
export type ExpiryDecision = { kind: "claim" | "fallback" | "review" | "done"; nextDeleteAt?: string };
export const nextRetryAt = (now: number, attempts: number) => new Date(now + (DELETE_RETRY_DELAYS_MS[Math.min(Math.max(attempts, 0), DELETE_RETRY_DELAYS_MS.length - 1)] || DELETE_RETRY_DELAYS_MS.at(-1)!)).toISOString();
export const decideExpiryFailure = ({ now = Date.now(), attempts, botApiAgeMs, ambiguous }: { now?: number; attempts: number; botApiAgeMs: number; ambiguous: boolean }): ExpiryDecision => {
  if (ambiguous) return { kind: "review", nextDeleteAt: nextRetryAt(now, attempts) };
  if (attempts >= DELETE_RETRY_LIMIT || botApiAgeMs >= 48 * 60 * 60_000) return { kind: "fallback", nextDeleteAt: nextRetryAt(now, attempts) };
  return { kind: "claim", nextDeleteAt: nextRetryAt(now, attempts) };
};
export const isPublicationVisible = (expiresAt: string | null | undefined, now = Date.now()) => Boolean(expiresAt && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) > now);
