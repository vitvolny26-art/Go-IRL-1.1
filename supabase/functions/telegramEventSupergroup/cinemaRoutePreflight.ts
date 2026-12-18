type ReadTelegram = (method: "getMe" | "getChat" | "getChatMember", args?: Record<string, unknown>) => Promise<unknown>;

const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" ? v as Record<string, unknown> : {};

/** Preflight only. Does not create a message or check forum-thread existence. */
export async function checkCinemaBotMembership(chatId: number, telegram: ReadTelegram): Promise<boolean> {
  if (!Number.isSafeInteger(chatId) || chatId >= 0) return false;
  const me = record(await telegram("getMe", {}));
  if (me.is_bot !== true || typeof me.id !== "number" || !Number.isSafeInteger(me.id) || me.id <= 0) return false;
  const chat = record(await telegram("getChat", {chat_id: chatId}));
  if (chat.id !== chatId || chat.type !== "supergroup" || chat.is_forum !== true) return false;
  const member = record(await telegram("getChatMember", {chat_id: chatId, user_id: me.id}));
  const subject = record(member.user);
  return subject.id === me.id && subject.is_bot === true &&
    (member.status === "administrator" || member.status === "creator");
}
