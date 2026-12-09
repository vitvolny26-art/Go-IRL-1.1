import { describe, expect, it, vi } from "vitest";
import { runJournaledSrPublication, selectSrWorkerClaim } from "../api/_shared/cinema-sr-worker-attempt";
import { validateSrPublicationAttempt } from "../api/_shared/cinema-sr-publication-attempt-journal";

const movieId = "c0000000-0000-4000-8000-000000000001";
const attemptId = "c0000000-0000-4000-8000-000000000002";
const eventId = "c0000000-0000-4000-8000-000000000003";
const row = {
  id: movieId,
  rank: 10,
  selection_week_start: "2026-12-10",
  selection_week_end: "2026-12-23",
  source_movie_key: "cs_olomouc_cinestar:123",
  readiness: { verified_source_run_id: "run-1", source_snapshot_run_id: "run-1", source_identity_verified: true, ready: true },
  publication_state: "approved",
  approved_by: "telegram:owner",
  approved_at: "2026-12-10T09:00:00Z",
  published_event_id: null,
  published_at: null,
};
const receipt = { eventId, chatId: -100000001, messageId: 500, independentProof: "exact-catalog-site-and-telegram" };

describe("Kino000(SR) Worker attempt journal", () => {
  it("binds the full selected cycle, exact card and ranks 8–10", () => {
    for (const rank of [8, 9, 10]) {
      const claim = selectSrWorkerClaim({ ...row, rank });
      expect(claim).toEqual({
        week_key: "2026-12-10..2026-12-23", source_run_id: "run-1", rank,
        catalog_movie_id: movieId, candidate_key: "cs_olomouc_cinestar:123", status: "started",
      });
      expect(validateSrPublicationAttempt({
        ...claim, attempt_id: attemptId, started_at: row.approved_at, finished_at: null,
        catalog_event_id: null, telegram_chat_id: null, telegram_message_id: null,
      }).rank).toBe(rank);
    }
    expect(() => selectSrWorkerClaim({ ...row, rank: 11 })).toThrow("claim_not_verified");
  });

  it("does not journal unapproved or inconsistent source evidence", () => {
    expect(() => selectSrWorkerClaim({ ...row, publication_state: "ready" })).toThrow("claim_not_verified");
    expect(() => selectSrWorkerClaim({
      ...row, readiness: { ...row.readiness, source_snapshot_run_id: "foreign-run" },
    })).toThrow("claim_not_verified");
  });

  it("runs no publication when the database cannot confirm a claim", async () => {
    const send = vi.fn();
    const journal = { claim: vi.fn().mockRejectedValue(Error("claim unavailable")), finish: vi.fn() };
    await expect(runJournaledSrPublication(journal, selectSrWorkerClaim(row), send)).rejects.toThrow("claim unavailable");
    expect(send).not.toHaveBeenCalled();
    expect(journal.finish).not.toHaveBeenCalled();
  });

  it("allows exactly one sender even when two attempts overlap", async () => {
    let seen = false;
    const journal = {
      claim: vi.fn(async () => {
        if (seen) throw Error("already claimed");
        seen = true;
        return attemptId;
      }),
      finish: vi.fn().mockResolvedValue(undefined),
    };
    const send = vi.fn().mockResolvedValue({ receipt, result: { ok: true } });
    const x = await Promise.allSettled([
      runJournaledSrPublication(journal, selectSrWorkerClaim(row), send),
      runJournaledSrPublication(journal, selectSrWorkerClaim(row), send),
    ]);
    expect(x.filter(p => p.status === "fulfilled")).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(journal.finish).toHaveBeenCalledExactlyOnceWith(attemptId, expect.objectContaining({
      status: "succeeded", catalog_event_id: eventId, telegram_chat_id: receipt.chatId, telegram_message_id: 500,
    }));
  });

  it("records unknown on an ambiguous failure without retrying the send", async () => {
    const send = vi.fn().mockRejectedValue(Error("provider response lost"));
    const journal = { claim: vi.fn().mockResolvedValue(attemptId), finish: vi.fn().mockResolvedValue(undefined) };
    await expect(runJournaledSrPublication(journal, selectSrWorkerClaim(row), send)).rejects.toThrow("provider response lost");
    expect(send).toHaveBeenCalledTimes(1);
    expect(journal.finish).toHaveBeenCalledExactlyOnceWith(attemptId, expect.objectContaining({
      status: "unknown", provider_outcome: "unknown",
    }));
  });

  it("does not treat a missing independently verified receipt as success", async () => {
    const journal = { claim: vi.fn().mockResolvedValue(attemptId), finish: vi.fn().mockResolvedValue(undefined) };
    const send = vi.fn().mockResolvedValue({ receipt: { ...receipt, independentProof: "", messageId: 0 }, result: {} });
    await expect(runJournaledSrPublication(journal, selectSrWorkerClaim(row), send)).rejects.toThrow("receipt_invalid");
    expect(journal.finish).toHaveBeenCalledExactlyOnceWith(attemptId, expect.objectContaining({ status: "unknown" }));
  });

  it("returns no success and never rewrites the terminal state after an unconfirmed journal update", async () => {
    const journal = { claim: vi.fn().mockResolvedValue(attemptId), finish: vi.fn().mockRejectedValue(Error("terminal write unconfirmed")) };
    const send = vi.fn().mockResolvedValue({ receipt, result: { ok: true } });
    await expect(runJournaledSrPublication(journal, selectSrWorkerClaim(row), send)).rejects.toThrow("terminal write unconfirmed");
    expect(send).toHaveBeenCalledTimes(1);
    expect(journal.finish).toHaveBeenCalledTimes(1);
  });
});
