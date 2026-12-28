import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicMasterRoute } from "./masterPublicRoute";
import { loadPublicMaster } from "./servicesProfessionalDirectory";
import mainSource from "../main.tsx?raw";
import cardSource from "./ServiceActivityCard.tsx?raw";
import publicPageSource from "./PublicMasterPage.tsx?raw";

const row = (id: string, slug = "viktor", profession = "massage") => ({
  profile_id: "profile-A", service_id: id, slug, service_specialization: profession,
  display_name: "Viktor", city_id: "olomouc", public_location: "Olomouc",
  service_name: "Sportovní masáž", duration_minutes: 60, price_czk: 700,
  currency: "CZK", public_link: "/master/massage/viktor", updated_at: "2026-12-26",
});
const stub = (rows: unknown[]) => {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  return { rpc, client: { rpc } as unknown as SupabaseClient };
};

describe("exact public master page", () => {
  it("recognizes nested and legacy links, preserving explicit locale", () => {
    expect(publicMasterRoute("/master/massage/viktor/cs/")).toEqual({ slug: "viktor", profession: "massage", language: "cs" });
    expect(publicMasterRoute("/beauty/viktor")).toEqual({ slug: "viktor", profession: null, language: undefined });
    expect(publicMasterRoute("/master/beauty-test/cs")).toEqual({ slug: "beauty-test", profession: null, language: "cs" });
    expect(publicMasterRoute("/masters")).toBeNull();
    expect(publicMasterRoute("/beauty/workspace")).toBeNull();
    expect(publicMasterRoute("/beauty/claim")).toBeNull();
    expect(publicMasterRoute("/master/massage/%ZZ")?.slug).toBe("");
  });

  it("uses only requested real source and does not return a different slug or profession", async () => {
    const { client, rpc } = stub([row("one"), row("two"), row("wrong-slug", "studio-vita"), row("wrong-profession", "viktor", "nails")]);
    const result = await loadPublicMaster("viktor", "massage", "cs", client);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("go_irl_get_public_master_v2", {
      p_slug: "viktor", p_profession: "massage", p_language: "cs",
    });
    expect(result.map((item) => item.serviceId)).toEqual(["one", "two"]);
    expect(result[0]).toMatchObject({ displayName: "Viktor", profession: "massage", publicLink: "/master/massage/viktor" });
  });

  it("fails closed on empty, invalid or ambiguous records", async () => {
    const noMatch = stub([row("unrelated", "studio-vita", "nails")]);
    expect(await loadPublicMaster("unknown-master", "nails", "en", noMatch.client)).toEqual([]);
    expect(await loadPublicMaster("", "nails", "en", noMatch.client)).toEqual([]);
    const ambiguous = stub([row("one"), { ...row("two"), profile_id: "profile-B" }]);
    expect(await loadPublicMaster("viktor", "massage", "cs", ambiguous.client)).toEqual([]);
  });

  it("uses server slots and booking only for the published master page", () => {
    expect(publicPageSource).toContain("serverOnly");
    expect(cardSource).toContain('serverOnly && snapshot.source !== "server"');
    expect(cardSource).toContain('serverOnly ? [] : localSlots');
    expect(cardSource).toContain("Public master booking requires server authorization");
    expect(cardSource).toContain("browserMock: false");
  });

  it("routes the exact profile separately from the unchanged catalog", () => {
    expect(mainSource).toContain("publicMasterRoute(window.location.pathname)");
    expect(mainSource).toContain("masterRoute ? <PublicMasterPage");
    expect(mainSource).toContain(": <ServicesCatalogView");
  });
});

it("accepts an explicitly resolved former slug but keeps the canonical current master link", async () => {
  const {client}=stub([{...row("one","ludmila","hairdresser"), requested_slug:"beauty-ludmila"}]);
  const result=await loadPublicMaster("beauty-ludmila","hairdresser","ru",client);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({slug:"ludmila",publicLink:"/master/hairdresser/ludmila"});
});
