import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import api from "../cinema.js";
import { mcpHandler } from "./go-irl-mcp.js";
import { publicApi } from "./unified-public-api.js";

const request = (method: string, params?: Record<string, unknown>, extra: HeadersInit = {}) =>
  new Request("https://go-irl.fun/mcp", { method: "POST", headers: {
    ...extra, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
  }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
const authorizeFixture = async () => null;

describe("INT005 canonical MCP routing", () => {
  it("routes /mcp before the SPA without adding an API function or replacing legacy events", async () => {
    const { rewrites } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as
      { rewrites: Array<{ source: string; destination: string }> };
    const idx = rewrites.findIndex((rewrite) => rewrite.source === "/mcp");
    const dest = rewrites[idx].destination;
    expect(dest).toBe("/api/cinema?route=mcp");
    expect(idx).toBeLessThan(rewrites.findIndex((rewrite) => rewrite.destination === "/index.html"));
    expect(rewrites.find((rewrite) => rewrite.source === "/api/v1/events")?.destination)
      .toBe("/api/cinema?route=v1-events");
    const upstream = vi.spyOn(globalThis, "fetch");
    try {
      const result = await api.fetch(new Request("https://go-irl.fun" + dest,
        request("initialize", { protocolVersion: "2025-06-18" })));
      expect(result.status).toBe(503);
      expect(await result.json()).toEqual({ error: "mcp_unavailable" });
      expect(upstream).not.toHaveBeenCalled();
      expect((await api.fetch(new Request("https://go-irl.fun" + dest))).headers.get("Allow")).toBe("POST");
    } finally {
      upstream.mockRestore();
    }
  });

  it("performs initialize, tool discovery and a real public catalog projection with an injected test gate", async () => {
    const rpc = vi.fn(async () => []);
    const handle = mcpHandler(publicApi(rpc), authorizeFixture);
    const init = await handle(request("initialize", { protocolVersion: "2025-06-18" }));
    expect((await init.json()).result.protocolVersion).toBe("2025-06-18");
    expect((await (await handle(request("tools/list"))).json()).result.tools).toHaveLength(8);
    const cities = await handle(request("tools/call", { name: "list_cities", arguments: { language: "cs" } }));
    expect((await cities.json()).result.structuredContent.data)
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "olomouc" })]));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed if the gate is unavailable or refuses a request", async () => {
    const catalog = vi.fn(async () => Response.json({ data: [] }));
    const tool = () => request("tools/call", { name: "list_cities" });
    expect((await mcpHandler(catalog)(tool())).status).toBe(503);
    expect((await mcpHandler(catalog, async () => { throw new Error("unavailable"); })(tool())).status)
      .toBe(503);
    const denied = await mcpHandler(catalog, async () => new Response(null,
      { status: 429, headers: { "Retry-After": "15" } }))(tool());
    expect(denied.status).toBe(429);
    expect(denied.headers.get("Retry-After")).toBe("15");
    expect(catalog).not.toHaveBeenCalled();
  });

  it("rejects unknown tools, invalid inputs and unexpected browser origins before catalog access", async () => {
    const catalog = vi.fn(async () => Response.json({ data: [] }));
    const handle = mcpHandler(catalog, authorizeFixture);
    const invalid = await handle(request("tools/call", { name: "list_cities", arguments: { limit: 5 } }));
    expect((await invalid.json()).error.code).toBe(-32602);
    const unknown = await handle(request("tools/call", { name: "write_record" }));
    expect((await unknown.json()).error.code).toBe(-32602);
    expect((await handle(request("initialize", {}, { Origin: "https://unrelated.example" }))).status)
      .toBe(403);
    expect(catalog).not.toHaveBeenCalled();
  });
});
