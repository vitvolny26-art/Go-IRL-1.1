import { describe, expect, it } from "vitest";
import { canPrepareBeautyTelegramShare, preparedTelegramBeautyShareEndpoint } from "./telegramPreparedBeautyShare";

describe("Beauty prepared Telegram share", () => {
  it("uses the same explicit Vercel transport pattern as Activity prepared share", () => {
    expect(preparedTelegramBeautyShareEndpoint).toBe("https://go-irl.fun/api/telegram/prepared-beauty-share");
  });

  it("recognizes legacy and editable published Beauty links", () => {
    expect(canPrepareBeautyTelegramShare("https://go-irl-1-0.vercel.app/beauty/beauty-06b9689e8b1ee69a")).toBe(true);
    expect(canPrepareBeautyTelegramShare("https://goirl.example/beauty/beauty-test-studio")).toBe(true);
  });

  it("does not intercept ordinary event or malformed Beauty links", () => {
    expect(canPrepareBeautyTelegramShare("https://t.me/GOirl_bot?startapp=3b172dd9-d5e2-4328-86a4-d4107a6359fc")).toBe(false);
    expect(canPrepareBeautyTelegramShare("https://goirl.example/master/hairdresser/ludmila/ru")).toBe(true);
    expect(canPrepareBeautyTelegramShare("https://goirl.example/beauty/workspace")).toBe(false);
    expect(canPrepareBeautyTelegramShare("https://go-irl-1-0.vercel.app/beauty/Test%20Studio")).toBe(false);
  });
});

describe("exact Telegram master share transport", () => {
  it("uses the current slug, calls native shareMessage only for a valid prepared ID, and reports success", async () => {
    const {sharePreparedTelegramBeauty} = await import("./telegramPreparedBeautyShare");
    const {vi} = await import("vitest");
    const shareMessage=vi.fn((_id:string,cb:(sent:boolean)=>void)=>cb(true));
    const fetchMock=vi.fn(async()=>new Response(JSON.stringify({preparedMessageId:"prepared-test"})));
    vi.stubGlobal("window",{Telegram:{WebApp:{initData:"fixture-data",shareMessage,isVersionAtLeast:()=>true}},setTimeout,clearTimeout});
    vi.stubGlobal("fetch",fetchMock);
    try {
      expect(await sharePreparedTelegramBeauty("https://go-irl.fun/master/hairdresser/ludmila/ru","", "ru")).toBe("shared");
      expect(shareMessage).toHaveBeenCalledWith("prepared-test",expect.any(Function));
      expect(fetchMock).toHaveBeenCalledWith(preparedTelegramBeautyShareEndpoint,expect.objectContaining({body:expect.stringContaining('"slug":"ludmila"')}));
    } finally {vi.unstubAllGlobals();}
  });

  it("returns unavailable before attempting native share on unsupported clients", async () => {
    const {sharePreparedTelegramBeauty} = await import("./telegramPreparedBeautyShare");
    const {vi} = await import("vitest");
    const shareMessage=vi.fn(); const fetchMock=vi.fn();
    vi.stubGlobal("window",{Telegram:{WebApp:{initData:"fixture-data",shareMessage,isVersionAtLeast:()=>false}},setTimeout,clearTimeout});
    vi.stubGlobal("fetch",fetchMock);
    try {
      expect(await sharePreparedTelegramBeauty("https://go-irl.fun/master/hairdresser/ludmila","", "ru")).toBe("unavailable");
      expect(fetchMock).not.toHaveBeenCalled();expect(shareMessage).not.toHaveBeenCalled();
    } finally {vi.unstubAllGlobals();}
  });
});

describe("native recipient picker lifecycle", () => {
  it("does not time out into another dialog while selecting recipients", async () => {
    const {sharePreparedTelegramBeauty} = await import("./telegramPreparedBeautyShare");
    const {vi} = await import("vitest");
    let callback: ((sent:boolean)=>void) | undefined;
    const shareMessage = vi.fn((_id:string, cb:(sent:boolean)=>void) => {callback = cb;});
    vi.useFakeTimers();
    vi.stubGlobal("window",{Telegram:{WebApp:{initData:"fixture-data",shareMessage,isVersionAtLeast:()=>true}},setTimeout,clearTimeout});
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({preparedMessageId:"prepared-test"}))));
    try {
      const result = sharePreparedTelegramBeauty("https://go-irl.fun/master/hairdresser/ludmila/ru","","ru");
      let completed = false;
      void result.then(()=>{completed=true;});
      await vi.advanceTimersByTimeAsync(0);
      expect(shareMessage).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(completed).toBe(false);
      callback?.(false);
      expect(await result).toBe("cancelled");
    } finally {vi.useRealTimers();vi.unstubAllGlobals();}
  });
});
