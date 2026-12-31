import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TelegramEventCardInput } from "./telegram-event-card";

const objects = vi.hoisted(() => new Map<string, Uint8Array>());
const render = vi.hoisted(() => vi.fn(async () => new Uint8Array([1, 2, 3])));

vi.mock("./env.js", () => ({ readEnv: () => "configured" }));
vi.mock("./telegram-share-card-image.js", () => ({ renderTelegramShareCardJpeg: render }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ storage: { from: () => ({
    // The real bucket accepts only JPEG.
    upload: async (path: string, body: Uint8Array, options: { contentType: string; upsert: boolean }) => {
      if (options.contentType !== "image/jpeg") return { error: new Error("mime type not supported") };
      if (!options.upsert && objects.has(path)) return { error: new Error("exists") };
      objects.set(path, body);
      return { error: null };
    },
    download: async (path: string) => objects.has(path)
      ? { data: new Blob([new Uint8Array(objects.get(path)!)]), error: null }
      : { data: null, error: new Error("missing") },
    list: async (folder: string) => ({
      data: [...objects.keys()].filter((path) => path.startsWith(`${folder}/`)).map((path) => ({ name: path.slice(folder.length + 1) })),
      error: null,
    }),
  }) } }),
}));

import { freshActivityShareCardJpeg } from "./activity-share-card-storage";

const card = {
  eventId: "11111111-1111-4111-8111-111111111111", title: "Волейбол", activity: "Волейбол", date: "3 янв", eventDate: "2027-01-03",
  time: "14:00", address: "Olomouc", participants: 1, capacity: 6, icon: "🏐", inviteUrl: "https://go-irl.fun/join/1", city: "Olomouc",
  organizerAvatarUrl: "https://x.test/avatar-1.jpg?token=a", sourceUpdatedAt: "2026-12-11T20:58:48Z",
  price: 200, level: "all", format: "group", environment: "indoor", language: "ru",
} satisfies TelegramEventCardInput;

describe("stored activity share card", () => {
  beforeEach(() => { objects.clear(); render.mockClear(); });

  it("is drawn once and reused while nothing on it changes", async () => {
    expect(await freshActivityShareCardJpeg(card)).toMatchObject({ source: "rendered" });
    expect((await freshActivityShareCardJpeg(card)).storageStage).toBeUndefined();
    const again = { ...card, participants: 4, organizerAvatarUrl: "https://x.test/avatar-1.jpg?token=b" };
    expect(await freshActivityShareCardJpeg(again)).toMatchObject({ source: "persisted" });
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("is drawn again after an edit or a new organizer picture", async () => {
    await freshActivityShareCardJpeg(card);
    await freshActivityShareCardJpeg({ ...card, sourceUpdatedAt: "2026-12-12T00:00:00Z", time: "15:00" });
    await freshActivityShareCardJpeg({ ...card, organizerAvatarUrl: "https://x.test/avatar-2.jpg?token=a" });
    expect(render).toHaveBeenCalledTimes(3);
  });
});
