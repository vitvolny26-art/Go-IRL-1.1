import { describe, expect, it, vi } from "vitest";
import { resolveCinemaTelegramRoute, resolveCityTelegramChatId } from "../api/_shared/telegram-city-publication-core";
import { checkCinemaBotMembership } from "../supabase/functions/telegramEventSupergroup/cinemaRoutePreflight";

const entries = [
  {city:"kyiv",chatId:-1009999999011,topicId:4},
  {city:"lviv",chatId:-1009999999012,topicId:4},
  {city:"odesa",chatId:-1009999999013,topicId:4},
];
const fake = entries[0].chatId;
describe("cinema destination preflight", () => {
  it("targets only the three confirmed-city overrides, not other publication routes", () => {
    for (const e of entries) {
      expect(resolveCinemaTelegramRoute(e.city,JSON.stringify(entries))).toEqual({chatId:e.chatId,topicId:4});
      expect(resolveCityTelegramChatId(e.city)).toBeNull();
    }
    for (const city of ["olomouc","brno","kharkiv"]) {
      expect(resolveCinemaTelegramRoute(city,undefined)?.topicId).toBe(4);
    }
  });
  it.each([[], entries.slice(0,2), [...entries.slice(0,2),{...entries[2],chatId:fake}], [{...entries[0],topicId:1},...entries.slice(1)]].map(set => ({set})))("fails closed on incomplete or invalid route set %#", ({set}) => {
    expect(resolveCinemaTelegramRoute("kyiv",JSON.stringify(set))).toBeNull();
  });
  function bot(status: string, isForum = true, returnedChat=fake, returnedBot=777) {
    return vi.fn(async (method: "getMe"|"getChat"|"getChatMember") => (
      method==="getMe"?{id:777,is_bot:true}:method==="getChat"?{id:returnedChat,type:"supergroup",is_forum:isForum}:
      {status,user:{id:returnedBot,is_bot:true}}
    ));
  }
  it("accepts an administrator only through read-only calls", async () => {
    const tg = bot("administrator");
    expect(await checkCinemaBotMembership(fake,tg)).toBe(true);
    expect(tg.mock.calls.map(x=>x[0])).toEqual(["getMe","getChat","getChatMember"]);
  });
  it.each([["member",true,fake,777],["left",true,fake,777],["administrator",false,fake,777],["administrator",true,-1009999999998,777],["administrator",true,fake,999]] as const)(
    "rejects wrong chat, missing forum or admin permissions %#", async (status,forum,chat,account) => {
      expect(await checkCinemaBotMembership(fake,bot(status,forum,chat,account))).toBe(false);
    }
  );
});
