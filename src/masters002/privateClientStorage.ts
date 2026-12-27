/** MASTERS002-CRM: browser-owned client storage.
 *
 * This module deliberately contains no client fields and has no Supabase or
 * server imports. The platform stores only a delivery envelope; the complete
 * card remains on the master's device or in the master's chosen CRM.
 */

export type Masters002DeliveryStatus = "pending" | "delivered" | "accepted" | "declined" | "expired";

export type Masters002BookingEnvelope = Readonly<{
  bookingId: string;
  clientId: string;
  masterId: string;
  serviceId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  status: Masters002DeliveryStatus;
  keyVersion: string;
}>;

export type Masters002LocalCard = Readonly<{
  envelope: Masters002BookingEnvelope;
  encryptedCard: string;
  receivedAt: string;
}>;

const STORAGE_KEY = "go-irl:masters002:private-client-cards:v1";

const isEnvelope = (value: unknown): value is Masters002BookingEnvelope => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return ["bookingId", "clientId", "masterId", "serviceId", "startsAtUtc", "endsAtUtc", "keyVersion"]
    .every((key) => typeof candidate[key] === "string" && candidate[key]);
};

export const isMasters002LocalCard = (value: unknown): value is Masters002LocalCard => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return isEnvelope(candidate.envelope)
    && typeof candidate.encryptedCard === "string"
    && typeof candidate.receivedAt === "string";
};

export const createMasters002Envelope = (input: Omit<Masters002BookingEnvelope, "status">): Masters002BookingEnvelope => ({
  ...input,
  status: "pending",
});

export const loadMasters002LocalCards = (storage: Pick<Storage, "getItem"> = localStorage): Masters002LocalCard[] => {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isMasters002LocalCard) : [];
  } catch {
    return [];
  }
};

export const saveMasters002LocalCard = (
  card: Masters002LocalCard,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): void => {
  if (!isMasters002LocalCard(card)) throw new Error("masters002_invalid_local_card");
  const cards = loadMasters002LocalCards(storage).filter((item) => item.envelope.bookingId !== card.envelope.bookingId);
  storage.setItem(STORAGE_KEY, JSON.stringify([...cards, card]));
};

export const receiveMasters002LocalCard = (
  envelope: Masters002BookingEnvelope,
  encryptedCard: string,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): Masters002LocalCard => {
  const card: Masters002LocalCard = { envelope: { ...envelope, status: "delivered" }, encryptedCard, receivedAt: new Date().toISOString() };
  saveMasters002LocalCard(card, storage);
  return card;
};

export const exportMasters002LocalCards = (
  storage: Pick<Storage, "getItem"> = localStorage,
): string => JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), cards: loadMasters002LocalCards(storage) }, null, 2);

export const importMasters002LocalCards = (
  serialized: string,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): number => {
  const parsed: unknown = JSON.parse(serialized);
  if (!parsed || typeof parsed !== "object" || (parsed as Record<string, unknown>).schemaVersion !== 1 || !Array.isArray((parsed as Record<string, unknown>).cards)) {
    throw new Error("masters002_invalid_backup");
  }
  const incoming = (parsed as { cards: unknown[] }).cards.filter(isMasters002LocalCard);
  if (incoming.length !== (parsed as { cards: unknown[] }).cards.length) throw new Error("masters002_invalid_backup");
  const merged = [...loadMasters002LocalCards(storage)];
  incoming.forEach((card) => {
    const index = merged.findIndex((item) => item.envelope.bookingId === card.envelope.bookingId);
    if (index >= 0) merged[index] = card; else merged.push(card);
  });
  storage.setItem(STORAGE_KEY, JSON.stringify(merged));
  return incoming.length;
};

export const masters002StorageKey = STORAGE_KEY;

export type Masters002ClientDirectoryTarget = Readonly<{
  mode: "local" | "zoho";
  /** URL is user-owned and never sent to GO IRL. */
  url?: string;
  label: string;
}>;

export const getMasters002ClientDirectoryTarget = (
  settings: Masters002ClientDirectoryTarget | null | undefined,
): Masters002ClientDirectoryTarget => settings?.mode === "zoho" && settings.url
  ? { mode: "zoho", url: settings.url, label: "Открыть моих клиентов в Zoho CRM" }
  : { mode: "local", label: "Открыть моих клиентов на этом устройстве" };
