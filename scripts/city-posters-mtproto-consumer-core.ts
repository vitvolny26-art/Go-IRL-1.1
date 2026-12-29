export type TerminalTarget = {
  event_id: string;
  telegram_message_id: number;
  last_error: string;
};

export function exactTargetCasUrl(base: string, row: TerminalTarget): URL {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(row.event_id) ||
      !Number.isSafeInteger(row.telegram_message_id) || row.telegram_message_id <= 0 ||
      !row.last_error.startsWith("terminal_telegram_delete:")) {
    throw new Error("del000_invalid_cas_target");
  }
  const url = new URL(`${base.replace(/\/$/, "")}/rest/v1/city_posters_telegram_publications`);
  url.searchParams.set("event_id", `eq.${row.event_id}`);
  url.searchParams.set("telegram_message_id", `eq.${row.telegram_message_id}`);
  url.searchParams.set("deleted_at", "is.null");
  url.searchParams.set("last_error", `eq.${row.last_error}`);
  return url;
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
