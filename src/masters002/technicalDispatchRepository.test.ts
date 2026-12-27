import { describe, expect, it, vi } from "vitest";
import { loadMasters002Dispatches, receiveMasters002Dispatches } from "./technicalDispatchRepository";

const row = { bookingId: "b1", clientId: "c1", masterId: "m1", serviceId: "s1", startsAtUtc: "2026-12-27T09:00:00Z", endsAtUtc: "2026-12-27T10:00:00Z", status: "pending", updatedAtUtc: "2026-12-27T08:00:00Z" };

describe("MASTERS002 technical dispatch repository", () => {
  it("reads only the technical dispatch RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [row], error: null });
    const result = await loadMasters002Dispatches("m1", { rpc });
    expect(result).toEqual([row]);
    expect(rpc).toHaveBeenCalledWith("go_irl_masters002_list_dispatches", { p_master_id: "m1" });
  });
  it("hands technical rows to the local receipt", async () => {
    const receive = vi.fn();
    const count = await receiveMasters002Dispatches("m1", { rpc: async () => ({ data: [row], error: null }) }, receive);
    expect(count).toBe(1);
    expect(receive).toHaveBeenCalledWith(row);
  });
});
