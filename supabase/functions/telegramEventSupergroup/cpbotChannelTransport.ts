// Prepared CPBot000 channel boundary. The existing Edge handler does not yet
// bind this module: a scoped durable reservation adapter is a release gate.
// No caller-provided authority, URL, destination, caption, or bytes are trusted.
type J = Record<string, unknown>;
type Channel = "site" | "telegram";
type Mode = "test" | "live";
type SiteIdentity = {
  eventId: string; cityId: string; slug: string; startsAt: string; endsAt: string;
  coverUrl: string; portraitUrl: string; officialUrl: string; timezone: string;
};
type TelegramTarget = { chatId: number; threadId: number | null };
type Binding = {
  mode: Mode; eventId: string; channel: Channel; target: string; eventRevision: string;
  mediaRevision: string; approvalId: string; approvalRevision: number;
  queueKey: string; queueVersion: number; queueRevision: string; queueClaim: string;
  manifestSha256: string; captionSha256: string; assetSha256: string;
  publicationKey: string; journalVersion: number; claimToken: string;
  attempt: number; requestId: string; requestSha256: string;
};
export type Reservation = Binding & {
  status: "RESERVED"; durable: true; leaseUntil: string; site: SiteIdentity;
  // Derived from durable readback, not caller-supplied fields.
  telegramAutoPublish: false;
  siteReceiptVerified: boolean;
  telegram?: TelegramTarget;
};
type SitePromotion = { eventId: string; status: "published"; telegramAutoPublish: false };
type PublicSiteReceipt = SiteIdentity & { visible: true };
type TelegramReceipt = { chatId: number; threadId: number | null; messageId: number };
type TelegramLedger = TelegramReceipt & {
  eventId: string; publicationKey: string; deletedAt: null; lastError: null;
};
type Media = { bytes: Uint8Array; mime: "image/jpeg" | "image/png" | "image/webp";
  caption: string; width: number; height: number };

export interface CpbotTransportPorts {
  readonly mode: Mode;
  // Must implement one-shot CAS in a private durable journal. A mere readback
  // or caller-supplied reservation is not enough, even with a valid digest.
  reserve(wire: J, sha256: string, binding: Binding): Promise<Reservation | null>;
  // Atomic exact event promotion with auto-Telegram suppression in one DB
  // transaction and matching live reservation. Never invokes Telegram.
  promoteSiteOnly(reservation: Reservation): Promise<SitePromotion | null>;
  // Query the actual public catalogue independently of the promotion response.
  readPublicSite(identity: SiteIdentity): Promise<PublicSiteReceipt | null>;
  // Load exact original Renderer asset/caption from trusted storage.
  readApprovedTelegramMedia(reservation: Reservation): Promise<Media | null>;
  // One actual provider request; no retry, text fallback, regeneration, edit or deletion.
  sendTelegramPhoto(target: TelegramTarget, media: Media): Promise<TelegramReceipt>;
  // Must be insert-only on the existing provider ledger; never overwrite an
  // existing message. If the insert is ambiguous, reconciliation is required.
  recordTelegramReceipt(reservation: Reservation, receipt: TelegramReceipt): Promise<boolean>;
  readTelegramReceipt(reservation: Reservation): Promise<TelegramLedger | null>;
}
export type TransportResult = {
  status: "verified" | "hold" | "unknown"; code: string; channel?: Channel;
  actualPublication: boolean | null; simulated: boolean; externalSends: number;
  retryAllowed: false; independentReadback: boolean; receipt?: J;
};

const object = (v: unknown): v is J => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string) => object(v) &&
  Object.keys(v).sort().join(",") === keys.split(",").sort().join(",");
const hash = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const uuid = (v: unknown): v is string => typeof v === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const pos = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256;
const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) :
  object(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
export const canonicalJson = (v: unknown) => JSON.stringify(canonical(v));
export async function sha256(v: string | Uint8Array): Promise<string> {
  const bytes = typeof v === "string" ? new TextEncoder().encode(v) : Uint8Array.from(v);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), x => x.toString(16).padStart(2,"0")).join("");
}
const wireKeys = "schema_version,origin,service,operation,request_id,canonical_manifest_json,service_envelope,attempt,testOnly,publicationAllowed";
const envKeys = "schema_version,request_id,origin,operation,canonical_event_uuid,event_revision,media_revision,manifest_sha256,approval_id,approval_revision,queue_key,expected_queue_version,queue_revision,queue_claim,channel,target,caption_sha256,asset_sha256,publication_key,expected_journal_version,claim_token,testOnly,publicationAllowed";

async function validate(raw: unknown, digest: unknown, mode: Mode): Promise<Binding | null> {
  if (!exact(raw,wireKeys) || !object(raw) || !hash(digest) || raw.schema_version !== 2 ||
      raw.origin !== "afishi" || raw.operation !== "publish.channel" || !text(raw.request_id) ||
      !pos(raw.attempt) || raw.testOnly !== (mode === "test") ||
      raw.publicationAllowed !== (mode === "live") || typeof raw.canonical_manifest_json !== "string" ||
      raw.canonical_manifest_json.length > 100000 || await sha256(canonicalJson(raw)) !== digest) return null;
  const e = raw.service_envelope;
  if (!exact(e,envKeys) || !object(e) || e.schema_version !== 2 || e.origin !== raw.origin ||
      e.operation !== raw.operation || e.request_id !== raw.request_id ||
      e.testOnly !== raw.testOnly || e.publicationAllowed !== raw.publicationAllowed ||
      (e.channel !== "site" && e.channel !== "telegram") ||
      raw.service !== (e.channel === "site" ? "existing_goirl_site" : "existing_telegram") ||
      !uuid(e.canonical_event_uuid) || !uuid(e.claim_token) || !hash(e.manifest_sha256) ||
      !hash(e.caption_sha256) || !hash(e.asset_sha256) || !hash(e.publication_key) ||
      !pos(e.expected_queue_version) || !pos(e.expected_journal_version) || !pos(e.approval_revision) ||
      !text(e.queue_key) || !text(e.queue_revision) || !text(e.queue_claim) || !text(e.event_revision) ||
      !text(e.media_revision) || !text(e.approval_id) || !text(e.target) ||
      await sha256(raw.canonical_manifest_json) !== e.manifest_sha256) return null;
  if (mode === "test" && (!e.queue_key.startsWith("cpbot-c03-fixture-c05-c061-") ||
      !e.canonical_event_uuid.startsWith("00000000-0000-4061-8") || e.target !== "fixture:" + e.channel)) return null;
  if (mode === "live" && (e.queue_key.startsWith("cpbot-c03-fixture") || e.target.startsWith("fixture:") ||
      e.canonical_event_uuid.startsWith("00000000-0000-4061-"))) return null;
  const m: unknown = JSON.parse(raw.canonical_manifest_json);
  if (!object(m) || canonicalJson(m) !== raw.canonical_manifest_json || m.schema_version !== 2 ||
      m.canonical_event_uuid !== e.canonical_event_uuid || m.event_revision !== e.event_revision ||
      m.media_revision !== e.media_revision || !Array.isArray(m.selected_channels) ||
      !m.selected_channels.includes(e.channel) || !Array.isArray(m.channels)) return null;
  const selected = m.channels.filter((x: unknown) => object(x) && x.channel === e.channel);
  const spec = selected[0];
  if (selected.length !== 1 || !object(spec) || spec.target !== e.target || spec.rights_verified !== true ||
      spec.caption_sha256 !== e.caption_sha256 || spec.asset_sha256 !== e.asset_sha256) return null;
  return {mode,eventId:e.canonical_event_uuid,channel:e.channel,target:e.target,eventRevision:e.event_revision,
    mediaRevision:e.media_revision,approvalId:e.approval_id,approvalRevision:e.approval_revision,queueKey:e.queue_key,
    queueVersion:e.expected_queue_version,queueRevision:e.queue_revision,queueClaim:e.queue_claim,
    manifestSha256:e.manifest_sha256,captionSha256:e.caption_sha256,assetSha256:e.asset_sha256,
    publicationKey:e.publication_key,journalVersion:e.expected_journal_version,claimToken:e.claim_token,
    attempt:raw.attempt,requestId:raw.request_id,requestSha256:digest};
}
const equivalent = (b: Binding, r: Reservation) => Object.entries(b).every(([key,value]) =>
  r[key as keyof Reservation] === value);
const sameSite = (expected: SiteIdentity, seen: PublicSiteReceipt | null): boolean =>
  !!seen && seen.visible === true && Object.entries(expected).every(([k,v]) => seen[k as keyof SiteIdentity] === v);
const validTarget = (t: TelegramTarget | undefined): t is TelegramTarget => !!t &&
  Number.isSafeInteger(t.chatId) && t.chatId !== 0 && (t.threadId === null || pos(t.threadId));
const sameTarget = (target: TelegramTarget, receipt: TelegramReceipt) =>
  receipt.chatId === target.chatId && receipt.threadId === target.threadId && pos(receipt.messageId);
const validSite = (s: SiteIdentity | undefined, event: string) => !!s &&
  s.eventId === event && Object.values(s).every(v => typeof v === "string" && v.length > 0) &&
  Number.isFinite(Date.parse(s.startsAt)) && Number.isFinite(Date.parse(s.endsAt)) &&
  Date.parse(s.startsAt) < Date.parse(s.endsAt);
function jpegDimensions(bytes: Uint8Array): [number,number] | null {
  if (bytes.length < 10 || bytes[0] !== 255 || bytes[1] !== 216 ||
      bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return null;
  for (let i=2; i+3<bytes.length;) {
    if (bytes[i++] !== 255) return null;
    while (bytes[i]===255) i++;
    const marker=bytes[i++];
    if (marker === 0xda || marker === 0xd9 || i+1>=bytes.length) return null;
    const size=bytes[i]*256+bytes[i+1];
    if (size<2 || i+size>bytes.length) return null;
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      if (size<8) return null;
      return [bytes[i+5]*256+bytes[i+6],bytes[i+3]*256+bytes[i+4]];
    }
    i+=size;
  }
  return null;
}
const validMedia = async (m: Media | null, b: Binding): Promise<boolean> =>
  !!m && m.mime === "image/jpeg" && m.width === 1080 && m.height === 1080 &&
  m.bytes.byteLength <= 10 * 1024 * 1024 &&
  jpegDimensions(m.bytes)?.join("x") === "1080x1080" &&
  m.caption.length > 0 && m.caption.length <= 1024 &&
  await sha256(m.bytes) === b.assetSha256 && await sha256(m.caption) === b.captionSha256;

/** Private adapter; do not route from Edge until a scoped real store and provider are verified. */
export async function dispatchCpbotChannel(raw: unknown, requestDigest: unknown, ports: CpbotTransportPorts,
  options: { allowLive?: boolean; now?: () => number } = {}): Promise<TransportResult> {
  const mode = ports.mode;
  let channel: Channel | undefined, externalSends = 0, effectPossible = false;
  const result = (status: TransportResult["status"], code: string, receipt?: J): TransportResult => ({
    status,code,channel,actualPublication:mode === "live" ? status === "verified" ? true : effectPossible ? null : false : false,
    simulated:mode === "test",externalSends,retryAllowed:false,independentReadback:status === "verified",
    ...(receipt ? {receipt} : {}),
  });
  if (mode !== "test" && (mode !== "live" || options.allowLive !== true))
    return result("hold","LIVE_DISABLED");
  try {
    const b = await validate(raw,requestDigest,mode);
    if (!b || !object(raw) || typeof requestDigest !== "string") return result("hold","BOUNDARY");
    channel = b.channel;
    const r = await ports.reserve(raw,requestDigest,b);
    const now = options.now ?? Date.now;
    if (!r || r.status !== "RESERVED" || r.durable !== true || !equivalent(b,r) ||
        !validSite(r.site,b.eventId) || r.telegramAutoPublish !== false ||
        !Number.isFinite(Date.parse(r.leaseUntil)) || Date.parse(r.leaseUntil) <= now())
      return result("hold","RESERVATION");
    if (mode === "live" && (channel === "site"
      ? r.target !== `site:${r.site.cityId}/${r.site.slug}`
      : !validTarget(r.telegram) || r.target !== `telegram:${r.telegram.chatId}:${r.telegram.threadId ?? "none"}`))
      return result("hold","DESTINATION_BINDING");
    if (channel === "site") {
      // Deliberately no Telegram function is called in this branch.
      effectPossible = true;
      const p = await ports.promoteSiteOnly(r);
      if (!p || p.eventId !== b.eventId || p.status !== "published" || p.telegramAutoPublish !== false)
        return result("unknown","SITE_PROMOTION_UNCONFIRMED");
      const seen = await ports.readPublicSite(r.site);
      if (!sameSite(r.site,seen)) return result("unknown","SITE_PUBLIC_READBACK_UNCONFIRMED");
      return result("verified","SITE_VERIFIED",{eventId:b.eventId,publicationKey:b.publicationKey,
        target:b.target,requestSha256:b.requestSha256,publicReadback:true,telegramAutoPublish:false});
    }
    // Never promote the site implicitly. A published site must be independently
    // verified and the approved Telegram destination/asset must be exact.
    if (!r.siteReceiptVerified || !validTarget(r.telegram) ||
        !sameSite(r.site,await ports.readPublicSite(r.site))) return result("hold","SITE_RECEIPT_REQUIRED");
    const existing = await ports.readTelegramReceipt(r);
    if (existing !== null) return result("hold","EXISTING_RECEIPT_RECONCILE");
    const media = await ports.readApprovedTelegramMedia(r);
    if (!await validMedia(media,b) || !media) return result("hold","APPROVED_MEDIA_MISMATCH");
    if (Date.parse(r.leaseUntil) <= now()) return result("hold","LEASE_EXPIRED");
    effectPossible = true;
    if (mode === "live") externalSends++;
    const sent = await ports.sendTelegramPhoto(r.telegram,media);
    if (!sameTarget(r.telegram,sent) || !await ports.recordTelegramReceipt(r,sent))
      return result("unknown","TELEGRAM_PROVIDER_OR_LEDGER_UNCONFIRMED");
    const observed = await ports.readTelegramReceipt(r);
    if (!observed || observed.eventId !== b.eventId || observed.publicationKey !== b.publicationKey ||
        !sameTarget(r.telegram,observed) || observed.messageId !== sent.messageId ||
        observed.deletedAt !== null || observed.lastError !== null)
      return result("unknown","TELEGRAM_RECEIPT_READBACK_UNCONFIRMED");
    return result("verified","TELEGRAM_VERIFIED",{eventId:b.eventId,publicationKey:b.publicationKey,
      target:b.target,chatId:sent.chatId,threadId:sent.threadId,messageId:sent.messageId,requestSha256:b.requestSha256});
  } catch {
    return result(effectPossible ? "unknown" : "hold",effectPossible ? "OUTCOME_UNKNOWN" : "PRECONDITION_FAILED");
  }
}

// Concrete helpers use the existing Edge Telegram transport and public
// catalogue route. The caller must supply the trusted, reserved destination,
// approved bytes and exact catalogue identity, never a client-supplied URL.
type ExistingTelegramApi = <T>(method: string, body: FormData) => Promise<T>;
export function createApprovedPhotoSender(telegramApi: ExistingTelegramApi) {
  return async (target: TelegramTarget, media: Media): Promise<TelegramReceipt> => {
    const form = new FormData();
    form.set("chat_id",String(target.chatId));
    if (target.threadId !== null) form.set("message_thread_id",String(target.threadId));
    form.set("caption",media.caption);
    form.set("photo",new Blob([Uint8Array.from(media.bytes)],{type:media.mime}),"approved.jpg");
    const sent = await telegramApi<{chat?:{id?:number};message_thread_id?:number;message_id?:number}>("sendPhoto",form);
    if (!sent.chat || sent.chat.id !== target.chatId || !pos(sent.message_id) ||
        (sent.message_thread_id ?? null) !== target.threadId) throw Error("telegram_exact_target_receipt_missing");
    return {chatId:sent.chat.id,threadId:sent.message_thread_id ?? null,messageId:sent.message_id};
  };
}
export async function readExactPublicSite(identity: SiteIdentity,
  fetcher: typeof fetch = fetch): Promise<PublicSiteReceipt | null> {
  const url=new URL("https://go-irl.fun/api/meta/offers");
  url.searchParams.set("city",identity.cityId);
  url.searchParams.set("language","cs");
  url.searchParams.set("event",identity.slug);
  const response=await fetcher(url,{method:"GET",cache:"no-store",redirect:"error"});
  if (!response.ok) return null;
  const body: unknown=await response.json();
  if (!object(body) || !Array.isArray(body.offers)) return null;
  const rows=body.offers.filter((v:unknown)=>object(v)&&v.eventId===identity.eventId);
  if (rows.length!==1 || !object(rows[0]))return null;
  const o=rows[0];
  if (o.cityId!==identity.cityId || o.canonicalSlug!==identity.slug || o.coverUrl!==identity.coverUrl ||
      o.portraitUrl!==identity.portraitUrl || o.officialUrl!==identity.officialUrl ||
      o.timezone!==identity.timezone || typeof o.startsAt!=="string" || typeof o.endsAt!=="string" ||
      Date.parse(o.startsAt)!==Date.parse(identity.startsAt) || Date.parse(o.endsAt)!==Date.parse(identity.endsAt))return null;
  return {...identity,visible:true};
}
