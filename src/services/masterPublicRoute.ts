import { isValidMasterPublicSlug } from "../beauty/beautyPublicSlug";
import type { Language } from "../types";

export type PublicMasterRoute = { slug: string; profession: string | null; language?: Language };
const languages = new Set(["ru", "uk", "cs", "en", "pl", "sk"]);
const reserved = new Set(["workspace", "claim"]);

// A path is recognized even with an invalid slug so it can fail closed rather than opening a catalog.
export function publicMasterRoute(pathname: string): PublicMasterRoute | null {
  const segments = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (segments[0] !== "master" && segments[0] !== "beauty") return null;
  if (segments.length < 2 || reserved.has(segments[1])) return null;
  const suffix = segments.length > 2 && languages.has(segments[segments.length - 1])
    ? segments.pop() as Language : undefined;
  const count = segments.length;
  if (count !== 2 && !(segments[0] === "master" && count === 3)) return null;
  const safePart = (value: string) => {
    try {
      const part = decodeURIComponent(value).trim().toLowerCase();
      return isValidMasterPublicSlug(part) ? part : "";
    } catch { return ""; }
  };
  return { slug: safePart(segments[count - 1]), profession: count === 3 ? safePart(segments[1]) : null, language: suffix };
}
