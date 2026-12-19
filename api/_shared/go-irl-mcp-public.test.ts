import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../cinema.js";
import { createPublicCatalogMcpRoute } from "./go-irl-mcp-public.js";
import { createQuotaGate } from "./go-irl-mcp-quota.js";
import { publicApi } from "./unified-public-api.js";

const endpoint = "https://go-irl.fun/mcp/public";
const key = "b".repeat(64); // fixture only
const languages = ["cs", "en", "ru", "uk", "pl", "sk"];
const tools = ["list_cities", "list_movies", "list_screenings", "list_events", "search_catalog",
  "list_services", "list_activities", "list_offers"];

const jsonRpc = (method: string, params?: Record<string, unknown>, headers?: HeadersInit, url = endpoint) => {
  const combined = new Headers(headers);
  combined.set("content-type", "application/json");
  combined.set("accept", "application/json, text/event-stream");
  return new Request(url, {
    method: "POST",
    headers: combined,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
};
const call = (name: string, args: Record<string, unknown>) => jsonRpc("tools/call", { name, arguments: args });
const permit = { data: [{ allowed: true, retry_after: 0 }], error: null };

afterEach(() => vi.unstubAllEnvs());

describe("INT006 isolated anonymous MCP catalog", () => {
  it("rewrites only the additional endpoint through the existing cinema function, default closed", async () => {
    const { rewrites } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as
      { rewrites: Array<{ source: string; destination: string }> };
    const index = rewrites.findIndex(r => r.source === "/mcp/public");
    expect(index).toBeGreaterThan(-1);
    expect(index).toBeLessThan(rewrites.findIndex(r => r.destination === "/index.html"));
    expect(rewrites.find(r => r.source === "/mcp")?.destination).toBe("/api/cinema?route=mcp");
    expect(rewrites[index].destination).toBe("/api/cinema?route=mcp-public");

    vi.stubEnv("INT006_MCP_PUBLIC_ENABLED", "");
    const dest = "https://go-irl.fun" + rewrites[index].destination;
    const res = await api.fetch(jsonRpc("initialize", {}, {}, dest));
    expect(res.status).toBe(503);
    expect(res.headers.has("www-authenticate")).toBe(false);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("INT006_MCP_PUBLIC_ENABLED", "1");
    expect((await api.fetch(jsonRpc("initialize", {}, {}, dest))).status).toBe(503);
  });

  it("negotiates streamable HTTP without identity and invokes all eight tools in all six supported languages", async () => {
    const rpc = vi.fn(async (name: string, args: Record<string, string | number>) => {
      const cityId = args.p_city_id ?? args.p_requested_city_id;
      if (cityId !== "olomouc") return [];
      const starts_at = "2027-01-01T10:00:00Z";
      if (name === "city_posters_cinema_catalog") return [{
        movie_id: "movie-fixture", movie_title: "Fixture movie", screening_id: "screening-fixture", starts_at,
      }];
      if (name === "city_posters_event_catalog") {
        if (args.p_vertical === "city_special") return [
          { occurrence_id: "event-fixture", title: "Fixture market", vertical: "city_special", subcategory: "other", starts_at },
          { occurrence_id: "offer-fixture", title: "Fixture offer", vertical: "city_special", subcategory: "offer", starts_at },
        ];
        return [];
      }
      if (name === "go_irl_list_public_activity_previews_v2") return [{
        id: "activity-fixture", city_id: cityId, title_cs: "Fixture activity", title_ru: "Fixture activity", address: "private",
      }];
      if (name === "go_irl_list_public_beauty_professionals_v3") return [{
        city_id: cityId, slug: "service-fixture", display_name: "Fixture professional", service_name: "Fixture service",
      }];
      return [];
    });
    const budget = vi.fn(async () => permit);
    const handler = createPublicCatalogMcpRoute(publicApi(rpc), {
      enabled: () => true, quotaHmacKey: () => key, takeQuota: budget,
    });
    const init = await handler(jsonRpc("initialize", { protocolVersion: "2025-11-25" }));
    expect(init.status).toBe(200);
    expect((await init.json()).result.protocolVersion).toBe("2025-11-25");
    expect(init.headers.has("www-authenticate")).toBe(false);
    const listed = (await (await handler(jsonRpc("tools/list"))).json()).result.tools;
    expect(listed.map((x: { name: string }) => x.name)).toEqual(tools);
    expect(listed.every((x: { annotations: { readOnlyHint: boolean; destructiveHint: boolean } }) =>
      x.annotations.readOnlyHint && !x.annotations.destructiveHint)).toBe(true);

    for (const language of languages) {
      for (const name of tools) {
        const response = await handler(call(name, name === "list_cities" ? { language } : { language, city: "olomouc", limit: 1 }));
        const rpcResult = await response.json();
        expect(response.status, `${name}/${language}`).toBe(200);
        expect(rpcResult.result.isError, `${name}/${language}`).toBeUndefined();
        const data = rpcResult.result.structuredContent;
        if (name === "list_cities") expect(data.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: "olomouc" })]));
        else if (name === "search_catalog") {
          expect(data.movies.meta.language).toBe(language);
          expect(data.movies.data[0].movie_id).toBe("movie-fixture");
          expect(data.events.data[0].occurrence_id).toBe("event-fixture");
        } else {
          expect(data.meta.language).toBe(language);
          expect(data.data, name).toHaveLength(1);
          if (name === "list_activities") {
            expect(data.data[0].content_language).toBe(language === "cs" ? "cs" : "ru");
            expect(data.data[0]).not.toHaveProperty("address");
          }
        }
      }
    }
    const empty = await handler(call("list_events", { city: "brno", language: "cs" }));
    expect((await empty.json()).result.structuredContent.data).toEqual([]);
    expect(budget).toHaveBeenCalledTimes(51);
    // Every anonymous call uses one shared bucket; the caller controls no key material.
    expect(new Set(budget.mock.calls.map((args: unknown[]) => args[0])).size).toBe(1);
  });

  it("reads real-shaped public fixture projections without forwarding bearer, cookie, or caller-provided identity", async () => {
    const rpc = vi.fn(async () => [{
      city_id: "olomouc", display_name: "Fixture salon", service_name: "Fixture service",
      provider_email: "private@example.invalid", provider_phone: "not public", slug: "fixture",
    }]);
    const catalog = vi.fn(publicApi(rpc));
    const quota = vi.fn(async () => permit);
    const handler = createPublicCatalogMcpRoute(catalog, { enabled: () => true, quotaHmacKey: () => key, takeQuota: quota });
    const request = jsonRpc("tools/call", { name: "list_services", arguments: { city: "olomouc", language: "cs" } }, {
      Authorization: "Bearer fixture", Cookie: "local=fixture", "X-Forwarded-For": "203.0.113.5",
    });
    const body = await (await handler(request)).text();
    expect(body).toContain("Fixture salon");
    expect(body).not.toContain("private@example.invalid");
    expect(body).not.toContain("not public");
    const outbound = catalog.mock.calls[0][0];
    expect(outbound.method).toBe("GET");
    expect([...outbound.headers]).toEqual([]);
  });

  it("uses a different quota key than a private owner and fails closed on unconfigured, denied and unavailable quota", async () => {
    const catalog = vi.fn(async () => Response.json({ data: [] }));
    const quota = vi.fn(async () => permit);
    const privateGate = createQuotaGate({
      verifyIdentity: async () => ({ issuer: "https://go-irl.fun", subject: "fixture-owner" }),
      hmacKey: key, takeQuota: quota,
    });
    await privateGate(jsonRpc("initialize"));
    const make = (enabled: boolean, quotaHmacKey = key) =>
      createPublicCatalogMcpRoute(catalog, { enabled: () => enabled, quotaHmacKey: () => quotaHmacKey, takeQuota: quota });
    expect((await make(true)(call("list_cities", { language: "cs" }))).status).toBe(200);
    const hashes = (quota.mock.calls as unknown[][]).map(x => x[0]);
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).not.toBe(hashes[1]);
    catalog.mockClear();
    expect((await make(false)(jsonRpc("initialize"))).status).toBe(503);
    expect((await make(true, "invalid")(jsonRpc("initialize"))).status).toBe(503);
    quota.mockResolvedValueOnce({ data: [{ allowed: false, retry_after: 23 }], error: null });
    const throttled = await make(true)(call("list_cities", {}));
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get("retry-after")).toBe("23");
    quota.mockRejectedValueOnce(new Error("fixture db unavailable"));
    expect((await make(true)(call("list_cities", {}))).status).toBe(503);
    expect(catalog).not.toHaveBeenCalled();
  });

  it("rejects non-POST, unapproved Origin, unknown tools and invalid language", async () => {
    const catalog = vi.fn(async () => Response.json({ data: [] }));
    const route = createPublicCatalogMcpRoute(catalog, {
      enabled: () => true, quotaHmacKey: () => key, takeQuota: async () => permit,
    });
    const wrongMethod = await route(new Request(endpoint));
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("Allow")).toBe("POST");
    expect((await route(jsonRpc("initialize", {}, { Origin: "https://unrelated.invalid" }))).status).toBe(403);
    expect((await (await route(call("delete_record", {}))).json()).error.code).toBe(-32602);
    expect((await (await route(call("list_cities", { language: "xx" }))).json()).error.code).toBe(-32602);
    expect(catalog).not.toHaveBeenCalled();
  });
});
