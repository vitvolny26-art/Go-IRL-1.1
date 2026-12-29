export type FallbackTarget = {
  event_id: string;
  city_id: string;
  telegram_chat_id: number;
  telegram_message_id: number;
  expires_at: string;
  updated_at: string;
  next_delete_at: string | null;
  delete_state: string;
  mtproto_required: boolean;
  delete_attempts: number;
  publication_fingerprint: string | null;
  last_error: string | null;
  deleted_at: string | null;
};

const tableUrl = (base: string) => new URL(`${base.replace(/\/$/, "")}/rest/v1/city_posters_telegram_publications`);
const validDate = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));
const optionalString = (value: unknown): value is string | null => value === null || typeof value === "string";
const isExactTarget = (row: FallbackTarget) =>
  row != null &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.event_id) &&
  typeof row.city_id === "string" && row.city_id.length > 0 &&
  Number.isSafeInteger(row.telegram_chat_id) && row.telegram_chat_id < 0 &&
  Number.isSafeInteger(row.telegram_message_id) && row.telegram_message_id > 0 &&
  validDate(row.expires_at) && validDate(row.updated_at) &&
  (row.next_delete_at === null || validDate(row.next_delete_at)) &&
  row.deleted_at === null && row.delete_state === "fallback_pending" &&
  row.mtproto_required === true &&
  Number.isSafeInteger(row.delete_attempts) && row.delete_attempts >= 0 &&
  optionalString(row.publication_fingerprint) && optionalString(row.last_error);

export function isDueFallbackTarget(row: FallbackTarget, now: string): boolean {
  return validDate(now) && isExactTarget(row) &&
    Date.parse(row.expires_at) <= Date.parse(now) &&
    (row.next_delete_at === null || Date.parse(row.next_delete_at) <= Date.parse(now));
}

export function buildFallbackQueueUrl(base: string, now: string, limit: number): URL {
  if (!validDate(now) || !Number.isInteger(limit) || limit < 1 || limit > 25) {
    throw new Error("del000_invalid_queue_parameters");
  }
  const url = tableUrl(base);
  url.searchParams.set("select", "event_id,city_id,telegram_chat_id,telegram_message_id,expires_at,updated_at,next_delete_at,delete_state,mtproto_required,delete_attempts,publication_fingerprint,last_error,deleted_at");
  url.searchParams.set("deleted_at", "is.null");
  url.searchParams.set("delete_state", "eq.fallback_pending");
  url.searchParams.set("mtproto_required", "eq.true");
  url.searchParams.set("expires_at", `lte.${now}`);
  url.searchParams.set("or", `(next_delete_at.is.null,next_delete_at.lte.${now})`);
  url.searchParams.set("order", "next_delete_at.asc.nullsfirst,expires_at.asc,event_id.asc");
  url.searchParams.set("limit", String(limit));
  return url;
}

export function exactTargetCasUrl(base: string, row: FallbackTarget): URL {
  if (!isExactTarget(row)) throw new Error("del000_invalid_cas_target");
  const url = tableUrl(base);
  // Match the entire actionable snapshot, including the current retry revision.
  for (const key of [
    "event_id", "city_id", "telegram_chat_id", "telegram_message_id", "expires_at",
    "updated_at", "next_delete_at", "delete_state", "mtproto_required", "delete_attempts",
    "publication_fingerprint", "last_error", "deleted_at",
  ] as const) {
    const value = row[key];
    url.searchParams.set(key, value === null ? "is.null" : `eq.${value}`);
  }
  return url;
}

export function deletionReconcileBody(now: string) {
  if (!validDate(now)) throw new Error("del000_invalid_reconcile_time");
  return { deleted_at: now, updated_at: now, last_error: null, delete_state: "deleted", mtproto_required: false, next_delete_at: null } as const;
}

export function isExactReconcileReceipt(row: FallbackTarget, receipt: unknown, now: string): boolean {
  if (!Array.isArray(receipt) || receipt.length !== 1 || !receipt[0] || typeof receipt[0] !== "object") return false;
  const r = receipt[0];
  return r.event_id === row.event_id && r.city_id === row.city_id &&
    r.telegram_chat_id === row.telegram_chat_id && r.telegram_message_id === row.telegram_message_id &&
    r.publication_fingerprint === row.publication_fingerprint &&
    validDate(r.expires_at) && Date.parse(r.expires_at) === Date.parse(row.expires_at) &&
    validDate(r.updated_at) && Date.parse(r.updated_at) === Date.parse(now) && r.delete_attempts === row.delete_attempts &&
    validDate(r.deleted_at) && Date.parse(r.deleted_at) === Date.parse(now) &&
    r.delete_state === "deleted" && r.mtproto_required === false && r.next_delete_at === null && r.last_error === null;
}

export type DeletionEvidence = "initially_absent" | "still_present" | "confirmed_deleted";

export function deletionEvidence(beforePresent: boolean, afterPresent: boolean, deleteAcknowledged: boolean): DeletionEvidence {
  if (!beforePresent) return "initially_absent";
  if (!deleteAcknowledged || afterPresent) return "still_present";
  return "confirmed_deleted";
}

export function canReconcile(evidence: DeletionEvidence): boolean {
  return evidence === "confirmed_deleted";
}

// Keep review/retry records out of both the new Edge queue and the live legacy
// Edge's terminal-prefix filter until the approved Edge cutover.
const mtprotoTerminalPrefix = "terminal_telegram_delete:mtproto_";
export type FallbackReviewReason = "initially_absent" | "delete_forbidden" | "identity_mismatch" | "retry_exhausted";
export const MAX_FALLBACK_ATTEMPTS = 8;

export function isDeleteForbidden(error: unknown): boolean {
  // mtcute may resolve a different RpcError constructor in Deno.
  if (!(error instanceof Error)) return false;
  const rpc = error as Error & {code?: unknown; text?: unknown};
  return rpc.code === 403 && rpc.text === "MESSAGE_DELETE_FORBIDDEN";
}

export function exactMessagePresent(value: unknown, messageId: number): boolean {
  if (!Array.isArray(value) || value.length !== 1) throw new Error("del000_invalid_message_readback");
  const message = value[0];
  if (message === null) return false;
  if (typeof message !== "object" || !message || message.id !== messageId) throw new Error("del000_message_identity_mismatch");
  return true;
}

export function fallbackDisposition(row: FallbackTarget, now: string, reason: FallbackReviewReason | "retryable") {
  if (!isDueFallbackTarget(row, now)) throw new Error("del000_invalid_disposition_target");
  const attempts = row.delete_attempts + 1;
  const reviewReason = reason !== "retryable" ? reason : attempts >= MAX_FALLBACK_ATTEMPTS ? "retry_exhausted" : null;
  return {
    updated_at: now,
    deleted_at: null,
    delete_state: reviewReason ? "needs_review" : "fallback_pending",
    mtproto_required: !reviewReason,
    next_delete_at: reviewReason ? null : new Date(Date.parse(now) + Math.min(360, 15 * 2 ** Math.min(attempts - 1, 5)) * 60_000).toISOString(),
    delete_attempts: attempts,
    last_error: mtprotoTerminalPrefix + (reviewReason ? reviewReason : "retry_deferred"),
  } as const;
}

export function isExactDispositionReceipt(row: FallbackTarget, receipt: unknown, body: ReturnType<typeof fallbackDisposition>): boolean {
  if (!Array.isArray(receipt) || receipt.length !== 1 || !receipt[0] || typeof receipt[0] !== "object") return false;
  const r = receipt[0];
  const sameTime = (a: unknown, b: unknown) => a === null && b === null || validDate(a) && validDate(b) && Date.parse(a) === Date.parse(b);
  return r.event_id === row.event_id && r.city_id === row.city_id &&
    r.telegram_chat_id === row.telegram_chat_id && r.telegram_message_id === row.telegram_message_id &&
    r.publication_fingerprint === row.publication_fingerprint && sameTime(r.expires_at,row.expires_at) &&
    sameTime(r.updated_at, body.updated_at) && r.deleted_at === null &&
    r.delete_state === body.delete_state && r.mtproto_required === body.mtproto_required &&
    sameTime(r.next_delete_at,body.next_delete_at) && r.delete_attempts === body.delete_attempts && r.last_error === body.last_error;
}
