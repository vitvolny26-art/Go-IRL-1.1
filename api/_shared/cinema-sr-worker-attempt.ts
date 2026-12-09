import type { SupabaseClient } from "@supabase/supabase-js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const dateKey = /^\d{4}-\d{2}-\d{2}$/;
const sourceKey = /^[A-Za-z0-9][A-Za-z0-9_.:+-]{0,239}$/;

export type SrWorkerClaim = {
  week_key: string;
  source_run_id: string;
  rank: number;
  catalog_movie_id: string;
  candidate_key: string;
  status: "started";
};

type Terminal = {
  status: "unknown";
  provider_outcome: "unknown";
  finished_at: string;
} | {
  status: "succeeded";
  provider_outcome: "published";
  catalog_event_id: string;
  telegram_chat_id: number;
  telegram_message_id: number;
  independent_receipt: string;
  finished_at: string;
};

export type SrWorkerJournal = {
  claim(row: SrWorkerClaim): Promise<string>;
  finish(id: string, outcome: Terminal): Promise<void>;
};

export function selectSrWorkerClaim(row: Record<string, unknown>): SrWorkerClaim {
  const q = row.readiness as Record<string, unknown> | undefined;
  const id = row.id;
  const rank = row.rank;
  const from = row.selection_week_start;
  const until = row.selection_week_end;
  const run = q?.verified_source_run_id;
  const key = row.source_movie_key;
  if (typeof id !== "string" || !uuid.test(id) || typeof rank !== "number" ||
      !Number.isInteger(rank) || rank < 1 || rank > 10 ||
      typeof from !== "string" || !dateKey.test(from) || typeof until !== "string" ||
      !dateKey.test(until) || (Date.parse(until) - Date.parse(from)) / 86_400_000 !== 13 ||
      typeof run !== "string" || !sourceKey.test(run) || q?.source_snapshot_run_id !== run ||
      q?.source_identity_verified !== true || q?.ready !== true ||
      typeof key !== "string" || !key.trim() || key.length > 240 ||
      row.publication_state !== "approved" || !row.approved_by ||
      typeof row.approved_at !== "string" || !Number.isFinite(Date.parse(row.approved_at)) ||
      row.published_event_id !== null || row.published_at !== null) {
    throw Error("cinema_sr_worker_claim_not_verified");
  }
  return { week_key: from + ".." + until, source_run_id: run, rank, catalog_movie_id: id, candidate_key: key, status: "started" };
}

export const createSrWorkerJournal = (db: SupabaseClient): SrWorkerJournal => ({
  async claim(row) {
    // The unique catalog_movie_id index is a deployment prerequisite.
    // On conflict do nothing; never overwrite another execution's claim or retry its side effects.
    const r = await db.from("cinema_sr_publication_attempts")
      .upsert(row, { onConflict: "catalog_movie_id", ignoreDuplicates: true })
      .select("attempt_id").maybeSingle();
    if (r.error || typeof r.data?.attempt_id !== "string" || !uuid.test(r.data.attempt_id)) {
      throw Error("cinema_sr_worker_claim_unavailable_or_already_started");
    }
    return r.data.attempt_id;
  },
  async finish(id, outcome) {
    const r = await db.from("cinema_sr_publication_attempts").update(outcome)
      .eq("attempt_id", id).eq("status", "started").select("attempt_id").maybeSingle();
    if (r.error || r.data?.attempt_id !== id) throw Error("cinema_sr_worker_terminal_receipt_unconfirmed");
  },
});

export type SrWorkerPublicationReceipt = {
  eventId: string;
  chatId: number;
  messageId: number;
  independentProof: string;
};

export async function runJournaledSrPublication<R>(
  journal: SrWorkerJournal,
  claim: SrWorkerClaim,
  publishAndReadBack: () => Promise<{ result: R; receipt: SrWorkerPublicationReceipt }>,
  clock: () => Date = () => new Date(),
): Promise<R> {
  const id = await journal.claim(claim);
  let written: { result: R; receipt: SrWorkerPublicationReceipt };
  try {
    written = await publishAndReadBack();
    const r = written.receipt;
    if (!uuid.test(r.eventId) || !Number.isSafeInteger(r.chatId) || r.chatId === 0 ||
      !Number.isSafeInteger(r.messageId) || r.messageId <= 0 || !r.independentProof.trim()) {
      throw Error("cinema_sr_worker_receipt_invalid");
    }
  } catch (error) {
    // A transport failure is not proof the provider did not publish.
    // Mark uncertain and preserve what was written for operator reconciliation.
    await journal.finish(id, { status: "unknown", provider_outcome: "unknown", finished_at: clock().toISOString() });
    throw error;
  }
  await journal.finish(id, {
    status: "succeeded", provider_outcome: "published", finished_at: clock().toISOString(),
    catalog_event_id: written.receipt.eventId, telegram_chat_id: written.receipt.chatId,
    telegram_message_id: written.receipt.messageId, independent_receipt: written.receipt.independentProof,
  });
  return written.result;
}
