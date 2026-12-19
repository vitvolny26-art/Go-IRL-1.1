export type OwnProfileIdentityReadiness = "loading" | "ready" | "unavailable";

type OwnProfileReadResult<T> = {
  source: T;
  available: boolean;
};

/** A trusted account must not show a guest or previous-account profile while its own read is pending. */
export function getOwnProfileIdentityReadiness<T>(
  trusted: boolean,
  currentSource: T,
  result: OwnProfileReadResult<T> | null,
): OwnProfileIdentityReadiness {
  if (!trusted) return "ready";
  if (!result || result.source !== currentSource) return "loading";
  return result.available ? "ready" : "unavailable";
}
