import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Query = { table: string; filters: Array<[string, string, unknown]> };

const fake = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  queries: [] as Array<{ table: string; filters: Array<[string, string, unknown]> }>,
}));

vi.mock("./supabase", () => {
  const matches = (row: Row, [operator, column, value]: [string, string, unknown]) => {
    if (operator === "eq") return row[column] === value;
    if (operator === "in") return (value as unknown[]).includes(row[column]);
    if (operator === "gte") return String(row[column]) >= String(value);
    return String(row[column]) <= String(value);
  };
  const from = (table: string) => {
    const query: Query = { table, filters: [] };
    fake.queries.push(query);
    let range: [number, number] = [0, 999];
    const builder: Record<string, unknown> = {};
    for (const operator of ["eq", "in", "gte", "lte"]) {
      builder[operator] = (column: string, value: unknown) => { query.filters.push([operator, column, value]); return builder; };
    }
    builder.select = () => builder;
    builder.order = () => builder;
    builder.range = (start: number, end: number) => { range = [start, end]; return builder; };
    builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
      const rows = (fake.tables[table] || []).filter((row) => query.filters.every((filter) => matches(row, filter)));
      return Promise.resolve({ data: rows.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)), error: null }).then(resolve, reject);
    };
    return builder;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    getUserKey: () => "user:me",
    supabase: {
      from,
      channel: () => channel,
      removeChannel: async () => undefined,
      rpc: async (_name: string, { p_activity_ids }: { p_activity_ids: string[] }) => ({
        data: p_activity_ids.map((id) => ({
          activity_id: id,
          joined_count: fake.tables.activity_members.filter((row) => row.activity_id === id && row.status === "joined").length,
        })),
        error: null,
      }),
    },
  };
});

const day = (offset: number) => {
  const value = new Date();
  value.setDate(value.getDate() + offset);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
};
const activity = (id: string, date: string, extra: Row = {}): Row => ({
  id, category_id: "sport", activity_ru: id, activity_cs: id, title_ru: id, title_cs: id,
  description_ru: "", description_cs: "", event_date: date, event_time: "18:00:00", city_id: "olomouc",
  address: "x", location_url: null, price: 0, capacity: 5, organizer: "o", organizer_key: "user:other",
  visibility: "public", urgent: false, popular: false, ...extra,
});
const member = (activityId: string, userKey: string, status = "joined"): Row => ({
  activity_id: activityId, user_key: userKey, display_name: userKey, status,
});

describe("activity feed loading", () => {
  beforeEach(() => {
    vi.resetModules();
    fake.queries.length = 0;
    fake.tables = { activities: [], activity_members: [], activity_attendance_feedback: [] };
  });

  it("requests only recent activities and their members, and keeps the user's own history", async () => {
    fake.tables.activities = [
      activity("past-mine", day(-60)),
      activity("past-other", day(-60)),
      activity("upcoming", day(5)),
      activity("upcoming-pending", day(6), { visibility: "invite" }),
      activity("hidden-private", day(6), { visibility: "private" }),
    ];
    fake.tables.activity_members = [
      member("past-mine", "user:me"),
      member("past-other", "user:x"),
      member("upcoming", "user:x"),
      member("upcoming-pending", "user:me", "pending"),
    ];
    const { useAppStore } = await import("./store");
    await useAppStore.getState().initialize();
    const state = useAppStore.getState();

    expect(state.syncError).toBeNull();
    expect(state.activities.map((item) => item.id)).toEqual(["upcoming", "upcoming-pending"]);
    expect(state.activities[0].members.map((item) => item.userKey)).toEqual(["user:x"]);
    expect(state.joinedIds).toEqual(["past-mine"]);
    expect(state.pendingIds).toEqual(["upcoming-pending"]);
    expect(state.participantHistory.map((item) => item.activity.id)).toEqual(["past-mine"]);
    expect(fake.queries.filter((query) => query.table === "activities").every((query) => query.filters.length > 0)).toBe(true);
    expect(fake.queries.filter((query) => query.table === "activity_members").every((query) => query.filters.length > 0)).toBe(true);
  });

  it("keeps the list on screen while it refreshes after returning to the app", async () => {
    fake.tables.activities = [activity("upcoming", day(5))];
    const { useAppStore } = await import("./store");
    const loading: boolean[] = [];
    await useAppStore.getState().initialize();
    const stop = useAppStore.subscribe((state) => loading.push(state.loading));
    fake.tables.activities.push(activity("new", day(6)));
    await useAppStore.getState().initialize();
    stop();
    expect(loading).not.toContain(true);
    expect(useAppStore.getState().activities.map((item) => item.id)).toEqual(["upcoming", "new"]);
  });

  it("does not lose activities beyond the API row limit", async () => {
    fake.tables.activities = Array.from({ length: 1203 }, (_, index) => activity(`event-${index}`, day(3)));
    const { useAppStore } = await import("./store");
    await useAppStore.getState().initialize();
    expect(useAppStore.getState().activities.length).toBe(1203);
  });
});
