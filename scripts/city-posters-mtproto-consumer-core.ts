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
