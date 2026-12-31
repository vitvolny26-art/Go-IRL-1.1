import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  offline: false,
  insertError: null as null | { code?: string; message: string },
  inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  members: [] as Array<Record<string, unknown>>,
}));

vi.mock("./authSession", async (importOriginal) => ({
  ...await importOriginal<typeof import("./authSession")>(),
  isTrustedAuthReady: () => true,
  isLegacyDemoAuthEnabled: () => false,
  supportsTrustedCoreAccess: () => true,
  getCurrentAuthIdentity: () => ({ source: "trusted-telegram", user: { userKey: "user:me" } }),
  getCurrentDisplayName: () => "Me",
}));
vi.mock("./onboarding/firstOnboarding", () => ({ ensureFirstOnboardingComplete: async () => undefined }));
vi.mock("./supabase", () => {
  const date = new Date();
  date.setDate(date.getDate() + 3);
  const activity = {
    id: "event", category_id: "sport", activity_ru: "a", activity_cs: "a", title_ru: "a", title_cs: "a", description_ru: "", description_cs: "",
    event_date: date.toISOString().slice(0, 10), event_time: "18:00:00", city_id: "olomouc", address: "x", location_url: null, price: 0, capacity: 5,
    organizer: "o", organizer_key: "user:other", visibility: "public", urgent: false, popular: false,
  };
  const from = (table: string) => {
    const read = () => fake.offline
      ? { data: null, error: new Error("offline") }
      : { data: table === "activities" ? [activity] : table === "activity_members" ? fake.members : [], error: null };
    const builder: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(read()).then(resolve, reject),
      insert: (row: Record<string, unknown>) => {
        fake.inserts.push({ table, row });
        const result = { data: { id: "new-event" }, error: table === "activity_members" ? fake.insertError : null };
        // The answer arrives, then the connection is lost.
        fake.offline = fake.offline || fake.insertError === null;
        return Object.assign(Promise.resolve(result), { select: () => ({ single: async () => result }) });
      },
    };
    for (const method of ["select", "eq", "in", "gte", "lte", "order", "range"]) builder[method] = () => builder;
    return builder;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    getUserKey: () => "user:me",
    supabase: {
      from,
      channel: () => channel,
      removeChannel: async () => undefined,
      rpc: async (_name: string, { p_activity_ids: ids }: { p_activity_ids: string[] }) => ({
        data: ids.map((id) => ({ activity_id: id, joined_count: 1 })), error: null,
      }),
    },
  };
});

describe("saving with an unstable connection", () => {
  beforeEach(() => {
    vi.resetModules();
    fake.offline = false;
    fake.insertError = null;
    fake.inserts.length = 0;
    fake.members = [];
  });

  it("reports a saved join even if the list cannot be refreshed afterwards", async () => {
    const { useAppStore } = await import("./store");
    await useAppStore.getState().initialize();
    expect(await useAppStore.getState().toggleJoin("event")).toBe("joined");
    expect(useAppStore.getState().joinedIds).toEqual(["event"]);
  });

  it("recognises a join that was already saved", async () => {
    const { useAppStore } = await import("./store");
    await useAppStore.getState().initialize();
    fake.insertError = { code: "23505", message: "duplicate key" };
    fake.members = [{ activity_id: "event", user_key: "user:me", display_name: "Me", status: "joined" }];
    expect(await useAppStore.getState().toggleJoin("event")).toBe("joined");
  });

  it("does not report a failed creation after the event is saved, so nobody creates it twice", async () => {
    const { useAppStore } = await import("./store");
    await useAppStore.getState().initialize();
    useAppStore.getState().setView("create");
    const id = await useAppStore.getState().createActivity({
      categoryId: "sport", activityText: "a", titleText: "a", descriptionText: "a", date: "2030-01-01", time: "18:00",
      cityId: "olomouc", address: "x", price: 0, capacity: 5, visibility: "invite",
    });
    expect(id).toBe("new-event");
    expect(fake.inserts.filter((item) => item.table === "activities")).toHaveLength(1);
    // The form decides when to close: invitations are still to be sent.
    expect(useAppStore.getState().view).toBe("create");
  });
});
