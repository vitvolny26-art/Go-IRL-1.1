import { timingSafeEqual } from "node:crypto";

export type MasterTelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    media_group_id?: string;
    from?: { id: number; is_bot?: boolean };
    chat?: { id: number; type?: string };
    text?: string;
    caption?: string;
    voice?: { file_id: string; duration?: number };
    photo?: Array<{ file_id: string; file_size?: number }>;
    document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  };
  callback_query?: { id: string; from?: { id: number }; data?: string };
};

export type MasterIntakeRecord = {
  key: string;
  senderId: number;
  chatId: number;
  messageId: number;
  groupId: string | null;
  kind: "text" | "voice" | "photo" | "document" | "link";
  text: string;
  fileId: string | null;
  fileName: string | null;
  status: "received";
};

export type IntakeRepository = {
  /** Returns false for a previously accepted key; must be atomic in the real adapter. */
  accept(record: MasterIntakeRecord): Promise<boolean>;
};

const fileExtensions = new Set(["pdf", "txt", "csv", "xlsx"]);
const maxFileBytes = 10 * 1024 * 1024;
const maxTextChars = 12_000;
const maxGroupChars = 128;

export function validSecret(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function parseMasterUpdate(input: unknown): MasterIntakeRecord | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const update = input as MasterTelegramUpdate;
  if (!Number.isSafeInteger(update.update_id) || update.update_id < 0) return null;
  const message = update.message;
  if (!message || !Number.isSafeInteger(message.message_id) || message.message_id < 0) return null;
  if (!Number.isSafeInteger(message.from?.id) || !Number.isSafeInteger(message.chat?.id)) return null;
  if (message.from?.is_bot || message.chat?.type !== "private") return null;
  const senderId = message.from!.id;
  const chatId = message.chat!.id;
  if (senderId <= 0 || chatId <= 0 || senderId !== chatId) return null;
  const text = message.text ?? message.caption ?? "";
  if (typeof text !== "string" || text.length > maxTextChars) return null;
  const groupId = message.media_group_id ?? null;
  if (groupId !== null && (typeof groupId !== "string" || groupId.length > maxGroupChars || !/^[\w-]+$/.test(groupId))) return null;

  let kind: MasterIntakeRecord["kind"] = "text";
  let fileId: string | null = null;
  let fileName: string | null = null;
  if (message.document) {
    const doc = message.document;
    if (typeof doc.file_name !== "string" || typeof doc.file_id !== "string" || !doc.file_id || !Number.isSafeInteger(doc.file_size) || doc.file_size! < 0 || doc.file_size! > maxFileBytes) return null;
    const ext = doc.file_name.split(".").pop()?.toLowerCase() || "";
    if (!fileExtensions.has(ext)) return null;
    kind = "document"; fileId = doc.file_id; fileName = doc.file_name;
  } else if (message.voice) {
    if (typeof message.voice.file_id !== "string" || !message.voice.file_id) return null;
    kind = "voice"; fileId = message.voice.file_id;
  } else if (message.photo?.length) {
    const photo = message.photo[message.photo.length - 1];
    if (typeof photo.file_id !== "string" || !photo.file_id) return null;
    kind = "photo"; fileId = photo.file_id;
  } else if (/https?:\/\/\S+/i.test(text)) kind = "link";
  if (!text.trim() && !fileId) return null;
  return { key: `master:${update.update_id}`, senderId, chatId, messageId: message.message_id, groupId, kind, text, fileId, fileName, status: "received" };
}

export async function receiveMasterUpdate(
  payload: unknown,
  repository: IntakeRepository,
  allowedKinds?: readonly MasterIntakeRecord["kind"][],
  allowSender?: (senderId: number) => Promise<boolean>,
): Promise<"accepted" | "duplicate" | "ignored"> {
  const record = parseMasterUpdate(payload);
  if (!record || (allowedKinds && !allowedKinds.includes(record.kind))) return "ignored";
  if (allowSender && !await allowSender(record.senderId)) return "ignored";
  return (await repository.accept(record)) ? "accepted" : "duplicate";
}
