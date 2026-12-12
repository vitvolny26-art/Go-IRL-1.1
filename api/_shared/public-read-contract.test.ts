import { describe, expect, it } from "vitest";
import {
  PUBLIC_READ_PAGE_MAX,
  parsePublicReadPagination,
  publicReadError,
  publicReadJson,
  publicReadSuccess,
} from "./public-read-contract.js";

describe("public read contract", () => {
  it("uses the documented pagination defaults", () => {
    expect(parsePublicReadPagination(new URLSearchParams())).toEqual({
      page: 1,
      pageSize: 25,
    });
  });

  it("rejects page sizes above the contract maximum", () => {
    expect(parsePublicReadPagination(new URLSearchParams("page_size=101"))).toEqual({
      error: "page_size_exceeds_max",
    });
    expect(PUBLIC_READ_PAGE_MAX).toBe(100);
  });

  it("builds stable success and error envelopes", () => {
    expect(publicReadSuccess("req-1", [{ id: "city-1" }], 1, 25, 1)).toEqual({
      data: [{ id: "city-1" }],
      meta: { request_id: "req-1", page: 1, page_size: 25, total: 1 },
    });
    expect(publicReadError("req-1", "invalid_filter", "Unknown filter")).toEqual({
      error: { code: "invalid_filter", message: "Unknown filter", details: {} },
      meta: { request_id: "req-1" },
    });
  });

  it("returns JSON with the contract content type and status", async () => {
    const response = publicReadJson(publicReadError("req-1", "bad_request", "Bad"), 400);
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({ error: { code: "bad_request" } });
  });
});
