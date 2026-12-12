import { describe, expect, it } from "vitest";
import { publicReadSuccess, parsePublicReadPagination } from "../_shared/public-read-contract.js";

describe("public events route contract", () => {
  it("supports bounded paging for the event catalog projection", () => {
    const params = new URLSearchParams("page=2&page_size=25");
    expect(parsePublicReadPagination(params)).toEqual({ page: 2, pageSize: 25 });
    expect(publicReadSuccess("req-1", [], 2, 25, 0).meta).toEqual({
      request_id: "req-1", page: 2, page_size: 25, total: 0,
    });
  });
});
