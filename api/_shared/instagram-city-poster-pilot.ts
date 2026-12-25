import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";
import { publishInstagramFeedImage } from "./instagram-publisher.js";

export const PILOT_EVENT_ID = "3bc82571-fad6-43eb-9420-c8ca4e76d903";
export const PILOT_ACTIVITY_ID = "7fe44af4-a238-4e95-9abc-883d05cd5dff";
export const PILOT_OCCURRENCE_ID = "40cf95d5-0c48-42ab-a6f2-76a5130bbf2a";
export type PilotCard = { eventId: string; caption: string; imageUrl: string; fingerprint: string; expiresAt: string };
export type PilotRecord = { status: "claimed" | "published" | "needs_review"; media_id: string | null };
type PublisherResult = { containerId: string; mediaId: string };
export type PilotDependencies = {
  loadCard: () => Promise<PilotCard>;
  readRecord: () => Promise<PilotRecord | null>;
  claim: (card: PilotCard) => Promise<boolean>;
  publish: (card: PilotCard) => Promise<PublisherResult>;
  finish: (result: PublisherResult) => Promise<void>;
  markReview: () => Promise<void>;
};
const dbClient = () => createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
};
export async function makePilotCard(input: {
  eventId: string; cityId: string; status: string; imageUrl: string | null; title: string; description: string;
  verified: boolean; occurrenceStatus: string; endsAt: string | null; sourceUrl: string | null;
}, storageOrigin: string, now = Date.now()): Promise<PilotCard> {
  if (input.eventId !== PILOT_EVENT_ID || input.cityId !== "olomouc" || input.status !== "published" ||
    !input.verified || input.occurrenceStatus !== "scheduled" || !input.endsAt ||
    !Number.isFinite(Date.parse(input.endsAt)) || Date.parse(input.endsAt) <= now ||
    !input.title.trim() || !input.description.trim() || !input.imageUrl || !input.sourceUrl) {
    throw new Error("instagram_pilot_card_unavailable");
  }
  const image = new URL(input.imageUrl);
  const source = new URL(input.sourceUrl);
  if (image.protocol !== "https:" || image.origin !== storageOrigin ||
      !image.pathname.startsWith("/storage/v1/object/public/city-posters-media/") ||
      !/\.jpe?g$/i.test(image.pathname) || image.username || image.password || image.search ||
      source.protocol !== "https:" || source.hostname !== "muo.cz" || source.username || source.password) {
    throw new Error("instagram_pilot_media_unavailable");
  }
  const caption = [input.title, input.description, "Muzeum moderního umění, Denisova 47, Olomouc.", "Více: " + source.href, "go-irl.fun"].join("\n\n");
  if (caption.length > 2200) throw new Error("instagram_pilot_caption_too_long");
  const fingerprint = await sha256(JSON.stringify([input.eventId, image.href, caption, input.endsAt]));
  return { eventId: input.eventId, caption, imageUrl: image.href, fingerprint, expiresAt: new Date(input.endsAt).toISOString() };
}
export async function makeActivityPilotCard(input: {
  eventId: string; cityId: string; categoryId: string; visibility: string; title: string;
  eventDate: string; eventTime: string; price: number; address: string; updatedAt: string;
}, now = Date.now()): Promise<PilotCard> {
  if (input.eventId !== PILOT_ACTIVITY_ID || input.cityId !== "olomouc" || input.categoryId !== "sport" ||
      input.visibility !== "public" || input.eventDate !== "2026-12-27" ||
      input.eventTime !== "18:00:00" || Date.parse("2026-12-27T18:00:00+01:00") <= now ||
      input.title !== "\u0412\u043e\u043b\u0435\u0439\u0431\u043e\u043b" || !input.address.includes("Pískomil") ||
      input.price !== 150 || !input.updatedAt) throw new Error("instagram_pilot_activity_changed");
  const image = new URL("/api/meta/event-preview", "https://go-irl.fun");
  image.searchParams.set("event", input.eventId);
  image.searchParams.set("language", "cs");
  image.searchParams.set("format", "image");
  const caption = ["Volejbal v Olomouci", "Neděle 27. prosince 2026, 18:00", "PC Pískomil, Olomouc", "Cena: 150 Kč",
    "Přihlášení a podrobnosti: https://go-irl.fun/e/" + input.eventId].join("\n\n");
  const fingerprint = await sha256(JSON.stringify([input.eventId, image.href, caption, input.updatedAt]));
  return { eventId: input.eventId, caption, imageUrl: image.href, fingerprint, expiresAt: "2026-12-27T17:00:00.000Z" };
}
export function productionPilotDependencies(eventId = PILOT_EVENT_ID): PilotDependencies {
  if (eventId !== PILOT_EVENT_ID && eventId !== PILOT_ACTIVITY_ID) throw new Error("instagram_pilot_unknown_event");
  if (readEnv("VERCEL_ENV") !== "production") throw new Error("instagram_pilot_production_only");
  if (requireEnv("INSTAGRAM_PUBLISH_ACCOUNT_ID") !== "17841480191590968") throw new Error("instagram_pilot_account_mismatch");
  const db = dbClient();
  const table = () => db.from("int009_instagram_pilot_publications");
  return {
    loadCard: async () => {
      if (eventId === PILOT_ACTIVITY_ID) {
        const { data, error } = await db.from("activities")
          .select("id,city_id,category_id,visibility,title_ru,event_date,event_time,price,address,updated_at")
          .eq("id", eventId).maybeSingle();
        if (error || !data) throw new Error("instagram_pilot_activity_not_found");
        return makeActivityPilotCard({ eventId: data.id, cityId: data.city_id, categoryId: data.category_id,
          visibility: data.visibility, title: data.title_ru, eventDate: data.event_date, eventTime: data.event_time,
          price: data.price, address: data.address, updatedAt: data.updated_at });
      }
      const [event, translation, occurrence] = await Promise.all([
        db.from("city_posters_events").select("id,city_id,status,hero_media_url").eq("id", PILOT_EVENT_ID).maybeSingle(),
        db.from("city_posters_event_translations").select("title,description,verified").eq("event_id", PILOT_EVENT_ID).eq("language", "cs").maybeSingle(),
        db.from("city_posters_occurrences").select("status,ends_at,occurrence_url").eq("id", PILOT_OCCURRENCE_ID).eq("event_id", PILOT_EVENT_ID).maybeSingle(),
      ]);
      if (event.error || translation.error || occurrence.error || !event.data || !translation.data || !occurrence.data) {
        throw new Error("instagram_pilot_card_unavailable");
      }
      return makePilotCard({
        eventId: event.data.id, cityId: event.data.city_id, status: event.data.status, imageUrl: event.data.hero_media_url,
        title: translation.data.title, description: translation.data.description, verified: translation.data.verified,
        occurrenceStatus: occurrence.data.status, endsAt: occurrence.data.ends_at, sourceUrl: occurrence.data.occurrence_url,
      }, new URL(requireEnv("SUPABASE_URL")).origin);
    },
    readRecord: async () => {
      const { data, error } = await table().select("status,media_id").eq("event_id", eventId).maybeSingle();
      if (error) throw new Error("instagram_pilot_ledger_unavailable");
      return data as PilotRecord | null;
    },
    claim: async card => {
      const { error } = await table().insert({ event_id: card.eventId, fingerprint: card.fingerprint, expires_at: card.expiresAt, status: "claimed" });
      if (error?.code === "23505") return false;
      if (error) throw new Error("instagram_pilot_claim_failed");
      return true;
    },
    publish: card => publishInstagramFeedImage({ imageUrl: card.imageUrl, caption: card.caption,
      onContainerCreated: async containerId => {
        const { data, error } = await table().update({ container_id: containerId }).eq("event_id", eventId).eq("status", "claimed").select("event_id").maybeSingle();
        if (error || !data) throw new Error("instagram_pilot_container_save_failed");
      },
    }),
    finish: async result => {
      const { data, error } = await table().update({ status: "published", container_id: result.containerId, media_id: result.mediaId, published_at: new Date().toISOString() })
        .eq("event_id", eventId).eq("status", "claimed").select("event_id").maybeSingle();
      if (error || !data) throw new Error("instagram_pilot_receipt_save_failed");
    },
    markReview: async () => {
      await table().update({ status: "needs_review" }).eq("event_id", eventId).eq("status", "claimed");
    },
  };
}

export async function runInstagramPilot(fingerprint: string, deps: PilotDependencies) {
  const card = await deps.loadCard();
  if (fingerprint !== card.fingerprint) return { status: 409, body: { error: "instagram_pilot_preview_changed" } };
  if (!await deps.claim(card)) return { status: 409, body: { error: "instagram_pilot_already_claimed", record: await deps.readRecord() } };
  try {
    const result = await deps.publish(card);
    await deps.finish(result);
    return { status: 200, body: { status: "published", mediaId: result.mediaId } };
  } catch (error) {
    // Only the controlled error classifier, never provider body or credentials.
    const message = error instanceof Error ? error.message : "";
    const safeReason = /^(instagram_(?:publish_(?:provider_failed:(?:create|publish|status):[0-9]{3}:[A-Za-z0-9_-]{1,40}|transport_failed:(?:create|publish):[A-Za-z0-9_-]{1,60}|response_invalid:(?:create|publish)|container_not_ready:[A-Za-z0-9_-]{1,40}|container_timeout|image_url_invalid|access_token_invalid)|pilot_(?:container_save_failed|receipt_save_failed)))$/.test(message) ? message : "unclassified";
    console.warn("instagram_pilot_reconcile_required", { eventId: card.eventId, reason: safeReason });
    // Ambiguous provider failure or receipt persistence failure: never retry automatically.
    await deps.markReview().catch(() => undefined);
    return { status: 503, body: { error: "instagram_pilot_reconcile_required" } };
  }
}
