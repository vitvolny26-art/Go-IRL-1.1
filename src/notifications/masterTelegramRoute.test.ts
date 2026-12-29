import { describe,it,expect,vi } from "vitest";
import { buildMasterTelegramUrl, masterTelegramPathForStart, masterTelegramStartForPath } from "./masterTelegramRoute";
import { EventNotificationDispatcher } from "./dispatcher";
import { telegramCacheMatches } from "../authSession";
import type { TelegramTrustedAuthSession } from "../authSession";
import type { EventNotificationDelivery } from "./types";
const id = "11111111-1111-4111-8111-111111111111";
describe("private MASTER001/SOCIAL022 Mini App navigation",()=>{
  it.each([
    ["/admin?beauty_transfer="+id, "m1-admin-"+id, "/admin?beauty_transfer="+id],
    ["/beauty/claim?owner_request="+id+"&via=telegram", "m1-claim-"+id, "/beauty/claim?owner_request="+id+"&via=telegram"],
    ["/admin", "m1-admin", "/admin?section=masters"],
    ["/beauty/workspace", "m1-workspace", "/beauty/workspace"],
  ])("roundtrips %s into Telegram without trusting the URL",(path,start,target)=>{
    expect(masterTelegramStartForPath(path)).toBe(start);
    expect(buildMasterTelegramUrl(path,"@GOirl_bot","/goirl/")).toBe("https://t.me/GOirl_bot/goirl?startapp="+start);
    expect(masterTelegramPathForStart(start,true)).toBe(target);
    expect(masterTelegramPathForStart(start,false)).toBeNull();
  });
  it("rejects arbitrary path, raw transfer token, injection and invalid config",()=>{
    for(const input of ["/admin?beauty_transfer="+id+"&role=superadmin","/beauty/claim?owner_transfer=secret","/beauty/claim?owner_request="+id,"//evil.test","/admin/other"]) expect(masterTelegramStartForPath(input)).toBeNull();
    for(const input of ["m1-admin-"+id+"--","m1-admin-foo","m1-claim-https://evil.test"]) expect(masterTelegramPathForStart(input,true)).toBeNull();
    expect(buildMasterTelegramUrl("/admin","evil.test/a")).toBeNull();
  });
  it("dispatches exact Telegram confirmation buttons and Mini App fallback even with activity_id",async()=>{
    const send = vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true,result:{message_id:7}})));
    const dispatcher=new EventNotificationDispatcher({telegramBotToken:"test",graphVersion:"v23.0",fetchImpl:send});
    const delivery:EventNotificationDelivery={id:"fixture",userKey:"admin",kind:"services.master001_owner_confirmation",activityId:id,payload:{title:{ru:"Мастер подтвердил"},ownerRequestId:id,master001DecisionEnabled:true,openPath:"/admin?beauty_transfer="+id},attemptCount:1,provider:"telegram",recipientId:"10001",language:"ru",openUrl:"https://go-irl.fun/admin?beauty_transfer="+id};
    expect(await dispatcher.send(delivery)).toEqual({status:"sent",providerMessageId:"7"});
    const request=JSON.parse(send.mock.calls[0][1].body);
    expect(request.reply_markup.inline_keyboard).toEqual([[{text:"Подтвердить кабинет",callback_data:"m1:a:"+id},{text:"Отклонить",callback_data:"m1:r:"+id}],[{text:"Admin",url:"https://t.me/GOirl_bot?startapp=m1-admin-"+id}]]);
  });
  it("does not mistake consent activity_id for activity invitation",async()=>{
    const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true,result:{message_id:8}})));
    const dispatcher=new EventNotificationDispatcher({telegramBotToken:"test",graphVersion:"v23.0",fetchImpl:send});
    await dispatcher.send({id:"fixture",userKey:"owner",kind:"services.promotion_consent_requested",activityId:id,payload:{title:{ru:"Согласие"},openPath:"/beauty/workspace"},attemptCount:1,provider:"telegram",recipientId:"10001",language:"ru",openUrl:"https://go-irl.fun/beauty/workspace"});
    expect(JSON.parse(send.mock.calls[0][1].body).reply_markup.inline_keyboard[0][0].url).toBe("https://t.me/GOirl_bot?startapp=m1-workspace");
  });
  it("sends Telegram-bound recipient request as a private Mini App link",async()=>{
    const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true,result:{message_id:9}})));
    const dispatcher=new EventNotificationDispatcher({telegramBotToken:"test",graphVersion:"v23.0",fetchImpl:send});
    const path="/beauty/claim?owner_request="+id+"&via=telegram";
    const receipt=await dispatcher.send({id:"fixture",userKey:"owner",kind:"services.master001_owner_confirmation",payload:{title:{ru:"Примите кабинет"},openPath:path,ownerRequestId:id},attemptCount:1,provider:"telegram",recipientId:"10001",language:"ru",openUrl:"https://go-irl.fun"+path});
    expect(receipt).toEqual({status:"sent",providerMessageId:"9"});
    expect(JSON.parse(send.mock.calls[0][1].body).reply_markup.inline_keyboard[0][0].url).toBe("https://t.me/GOirl_bot?startapp=m1-claim-"+id);
  });
  it("only reuses a cached verified Telegram session for the same live sender",()=>{
    const cached={source:"trusted-telegram",user:{telegramId:10001}} as TelegramTrustedAuthSession;
    const init=(id:number)=>new URLSearchParams({user:JSON.stringify({id})}).toString();
    expect(telegramCacheMatches(cached,init(10001))).toBe(true);
    expect(telegramCacheMatches(cached,init(10002))).toBe(false);
    expect(telegramCacheMatches(cached,"hash=no-user")).toBe(false);
    expect(telegramCacheMatches(null,init(10001))).toBe(false);
  });
});
