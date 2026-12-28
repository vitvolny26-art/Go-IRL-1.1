import { describe, expect, it } from "vitest";
import source from "./CardShareAction.tsx?raw";
import appSource from "../App.tsx?raw";
import serviceCardSource from "../services/ServiceActivityCard.tsx?raw";
import sportSource from "../verticals/SportVertical.tsx?raw";

describe("WhatsApp prepared share UX", () => {
  it("prepares the server JPEG before showing the modal", () => {
    const helper = source.slice(
      source.indexOf("const prepareCardShareFile = async"),
      source.indexOf("const prepareWhatsAppCard = async () =>"),
    );
    const handler = source.slice(
      source.indexOf("const prepareWhatsAppCard = async () =>"),
      source.indexOf("const share = async"),
    );
    expect(handler).toContain("buildCardShareDownloadUrl(content)");
    expect(handler).toContain("const prepared = await prepareCardShareFile(downloadUrl)");
    expect(helper).toContain("isBeautyCardShareContent(content)");
    expect(helper).toContain('response.headers.get("x-go-irl-share-alias")');
    expect(helper).toContain("!isServiceShare && !isActivitySharePublicAlias(activityShareAlias)");
    expect(helper).toContain('response.headers.get("content-type")');
    expect(helper).toContain('contentType !== "image/jpeg"');
    expect(helper).toContain("blob.size === 0");
    expect(helper).toContain("blob.size > maxPreparedWhatsAppImageBytes");
    expect(helper).toContain("const file = new File(");
    expect(helper).toContain("`${shareAlias}.jpg`");
    expect(helper).toContain("buildCardShareLandingUrl(isServiceShare");
    expect(helper).toContain("text: landingUrl");
    expect(handler).toContain("directSend: false");
    expect(handler).toContain("downloadAccepted: false");
    expect(handler).not.toContain("openExternalShareTarget");
  });

  it("keeps Activity alias validation strict and uses the Service slug for Service JPEGs", () => {
    const helper = source.slice(
      source.indexOf("const prepareCardShareFile = async"),
      source.indexOf("const prepareWhatsAppCard = async () =>"),
    );
    expect(helper).toContain('throw new Error("Missing Activity share alias")');
    expect(helper).toContain("beautySlugFromPublicLink(content.url)");
    expect(helper).toContain("const shareAlias = isServiceShare ? serviceSlug : activityShareAlias");
    expect(helper).toContain('throw new Error("Missing Service share slug")');
  });

  it("binds card preparation directly to the WhatsApp channel button", () => {
    const channelClick = source.slice(
      source.indexOf('if (channel.id === "whatsapp")'),
      source.indexOf("</button>", source.indexOf('if (channel.id === "whatsapp")')),
    );
    expect(channelClick).toContain("void prepareWhatsAppCard()");
    expect(channelClick).not.toContain("openExternalShareTarget");
  });

  it("detects native file sharing generically for Activity and Beauty JPEGs", () => {
    const capability = source.slice(
      source.indexOf("const canNativeShareFile = (file: File) =>"),
      source.indexOf("const prepareCardShareFile = async"),
    );
    expect(capability).not.toContain("canPrepareBeautyTelegramShare(url)");
    expect(capability).toContain('typeof navigator.share !== "function"');
    expect(capability).toContain('typeof navigator.canShare !== "function"');
    expect(capability).toContain("navigator.canShare({ files: [file] })");
  });

  it("attaches the JPEG and landing URL through the generic native Share channel", () => {
    const handler = source.slice(
      source.indexOf("const share = async"),
      source.indexOf("const downloadPreparedWhatsApp = () =>"),
    );
    expect(handler).toContain('if (channel === "native")');
    expect(handler).toContain("const prepared = await prepareCardShareFile()");
    expect(handler).toContain("canNativeShareFile(prepared.file)");
    expect(handler).toContain('typeof navigator.share === "function"');
    expect(handler).toContain("await navigator.share({ files: [prepared.file], title, text: prepared.text })");
    expect(handler).toContain('error.name === "AbortError"');
  });

  it("keeps manual download and wa.me only as the unsupported-device fallback", () => {
    const download = source.slice(
      source.indexOf("const downloadPreparedWhatsApp = () =>"),
      source.indexOf("const openPreparedWhatsApp = async () =>"),
    );
    const open = source.slice(
      source.indexOf("const openPreparedWhatsApp = async () =>"),
      source.indexOf("const activate = () =>"),
    );
    expect(download).toContain("webApp.downloadFile(");
    expect(download).toContain("URL.createObjectURL(prepared.file)");
    expect(open).not.toContain("navigator.share");
    expect(open).not.toContain("!prepared.directSend && !prepared.downloadAccepted");
    expect(open).toContain("https://wa.me/?text=");
  });

  it("shows compact fallback guidance when native attachment is unavailable", () => {
    const modal = source.slice(
      source.indexOf('className="whatsapp-share-prepared-backdrop"'),
      source.indexOf("document.body,", source.indexOf('className="whatsapp-share-prepared-backdrop"')),
    );
    expect(modal).toContain("!preparedWhatsApp.directSend ? (");
    expect(modal).toContain("whatsappCopy.fallbackHint");
    expect(modal).not.toContain("disabled={!preparedWhatsApp.directSend && !preparedWhatsApp.downloadAccepted}");
    expect(modal).toContain("void openPreparedWhatsApp()");
  });

  it("labels native file sharing generically and keeps WhatsApp wording for fallback", () => {
    expect(source).toContain('share: "Поделиться"');
    expect(source).toContain('open: "Отправить в WhatsApp"');
    expect(source).toContain('download: "Скачать JPEG"');
    expect(source).toContain("fallbackHint");
    expect(source).toContain("{whatsappCopy.open}");
  });

  it("uses the full card share pipeline in generic and Sport Activity details", () => {
    const genericDetails = appSource.slice(
      appSource.indexOf("function GenericActivitySheet"),
      appSource.indexOf("function CompletionBar"),
    );
    const sportDetails = sportSource.slice(sportSource.indexOf("export function SportActivitySheet"));
    for (const details of [genericDetails, sportDetails]) {
      expect(details).toContain("<CardShareAction");
      expect(details).toContain('variant="menu"');
      expect(details).toContain("sharePreparedTelegramEvent(activity, language)");
      expect(details).not.toContain("onShare(activity)");
    }
  });

  it("never overlays or opens a fallback over the native Telegram recipient picker", () => {
    expect(source).toContain('result === "shared" || result === "cancelled"');
    expect(source).toContain("telegramShareInFlight.current");
    expect(source).toContain('typeof document !== "undefined" && telegramFallback ? createPortal(');
    expect(source).not.toContain("(preparingTelegram || telegramFallback)");
  });

  it("passes the ISO Beauty date only to prepared card generation", () => {
    expect(source).toContain("sharePreparedTelegramBeauty(url, selectedDate || date, language)");
    expect(serviceCardSource).toContain("selectedDate={cardDate}");
  });
});
