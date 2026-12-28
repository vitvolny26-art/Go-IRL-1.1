import { afterEach, describe, expect, it, vi } from "vitest";
import handler from "../../../api/telegram/prepared-share";
import { loadTrustedBeautyShareArtwork, loadTrustedTelegramBeautyCard } from "../../../api/_shared/telegram-share-beauty";

vi.mock("../../../api/_shared/env", () => ({ readEnv: (key: string) => key === "TELEGRAM_BOT_TOKEN" ? "fixture-token" : "" }));
vi.mock("../../../supabase/functions/_shared/telegramInitData", () => ({
  TelegramInitDataValidationError: Error,
  validateTelegramInitData: async () => ({ user: { id: 999123 } }),
}));
vi.mock("../../../api/_shared/telegram-share-beauty", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../api/_shared/telegram-share-beauty")>(),
  loadTrustedTelegramBeautyCard: vi.fn(),
  loadTrustedBeautyShareArtwork: vi.fn(),
}));

const fixtureCard = {
  eventId: "5c8e899d-bf0b-4801-afa8-f2d3d1624aaa", language: "ru" as const,
  activity: "Fixture Master", title: "Haircut", inviteUrl: "https://t.me/GOirl_bot?startapp=hairdresser-fixture__tgmsg",
  date: "", eventDate: "", time: "", address: "", participants: 0, capacity: 0, icon: "", city: "Olomouc", price: 400, level: "", format: "", environment: "",
};
const fixtureArtwork = {imageUrl:"https://fixture.example/ru.jpg", version:"frozen-revision", generatedAt:"2026-12-28"};
const request = {method:"POST",query:{kind:"beauty"},body:{initData:"signed-test-fixture",slug:"ludmila",language:"ru"}};

function recorder() {
  let code = 0; let payload: unknown;
  const response = {
    setHeader: vi.fn(),
    status: (status: number) => { code = status; return response; },
    end: (body?: string) => { payload = body ? JSON.parse(body) : undefined; },
  };
  return {response, result:()=>({code,payload})};
}

afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});
describe("native master prepared payload",()=>{
  it("submits one real photo result and one profile action via the public versioned JPEG",async()=>{
    vi.mocked(loadTrustedTelegramBeautyCard).mockResolvedValue(fixtureCard);
    vi.mocked(loadTrustedBeautyShareArtwork).mockResolvedValue(fixtureArtwork);
    const fetchMock = vi.fn(async (url: string, options?: RequestInit)=>{
      if(url===fixtureArtwork.imageUrl && options?.method==="HEAD") return new Response(null,{headers:{"content-type":"image/jpeg","content-length":"234534"}});
      if(url.endsWith("/savePreparedInlineMessage")) return new Response(JSON.stringify({ok:true,result:{id:"fixture-prepared",expiration_date:1800000000}}));
      throw new Error("unexpected transport");
    });
    vi.stubGlobal("fetch",fetchMock);
    const out=recorder();await handler(request,out.response);
    expect(out.result()).toEqual({code:200,payload:{preparedMessageId:"fixture-prepared",expiresAt:1800000000}});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const body=JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(body.user_id).toBe(999123);
    expect(body.result).toMatchObject({type:"photo",photo_width:1080,photo_height:900,title:"Fixture Master",reply_markup:{inline_keyboard:[[{text:"Открыть профиль",url:fixtureCard.inviteUrl}]]}});
    expect(body.result.photo_url).toBe(body.result.thumbnail_url);
    const image=new URL(body.result.photo_url);
    expect(image.origin).toBe("https://go-irl-1-1.vercel.app");
    expect(image.searchParams.get("channel")).toBe("telegram");
    expect(image.searchParams.get("slug")).toBe("ludmila");
    expect(image.searchParams.get("v")).toBe("master-native-v2-frozen-revision");
  });
  it("does not prepare any message without a ready JPEG",async()=>{
    vi.mocked(loadTrustedTelegramBeautyCard).mockResolvedValue(fixtureCard);
    vi.mocked(loadTrustedBeautyShareArtwork).mockResolvedValue(null);
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    const out=recorder();await handler(request,out.response);
    expect(out.result()).toEqual({code:409,payload:{error:"beauty_card_not_ready"}});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
