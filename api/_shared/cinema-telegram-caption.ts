/** Public Telegram teasers only. Catalog descriptions remain unchanged. */
export const CINEMA_TELEGRAM_SYNOPSIS_MAX = 250;
export const CINEMA_TELEGRAM_CAPTION_MAX = 350;

const normalize = (value: string) => value.replace(/\s+/gu, " ").trim();

function shortSynopsis(value: string, budget: number, language: string): string {
  const clean = normalize(value);
  if (!clean || budget < 1) return "";
  const parts = Array.from(new Intl.Segmenter(language, { granularity: "sentence" }).segment(clean),
    ({ segment }) => segment.trim()).filter(Boolean);
  // A short ALL-CAPS trailer slogan is not a synopsis when plot text follows it.
  while (parts.length > 1 && parts[0].length <= 80 && /\p{Lu}/u.test(parts[0]) && !/\p{Ll}/u.test(parts[0])) {
    parts.shift();
  }
  const two = parts.slice(0, 2).join(" ");
  if (two.length <= budget) return two;
  if (parts[0]?.length <= budget) return parts[0];

  // If even one sentence is too long, stop at a complete word. No raw UTF-16 cut.
  const words = parts.join(" ").split(" ");
  let prefix = "";
  for (const word of words) {
    const next = prefix ? prefix + " " + word : word;
    if (next.length + 1 > budget) break;
    prefix = next;
  }
  return prefix ? prefix.replace(/[,;:–—-]+$/u, "") + "…" : "";
}

/** The approved override is a title, one or more plot paragraphs, and a short dated status.
 * If its structure or language does not match the selected title, use the localized fields.
 */
export function buildCinemaTelegramCaption(input: {
  title: string;
  description: string;
  dateRange: string;
  telegramText?: string;
  language: string;
}): string {
  const title = normalize(input.title);
  if (!title) throw new Error("cinema_telegram_title_missing");
  const blocks = (input.telegramText || "").trim().split(/\r?\n\s*\r?\n/u).map(normalize).filter(Boolean);
  const tail = blocks.at(-1) || "";
  const structured = blocks.length >= 3 && blocks[0] === title
    && tail.length <= 100 && /\d/u.test(tail);
  const dates = structured ? tail : normalize(input.dateRange);
  if (!dates) throw new Error("cinema_telegram_dates_missing");
  const budget = Math.min(CINEMA_TELEGRAM_SYNOPSIS_MAX, CINEMA_TELEGRAM_CAPTION_MAX - title.length - dates.length - 4);
  if (budget < 1) throw new Error("cinema_telegram_caption_fields_too_long");
  const description = structured ? blocks.slice(1, -1).join(" ") : input.description;
  const synopsis = shortSynopsis(description, budget, input.language);
  if (!synopsis) throw new Error("cinema_telegram_synopsis_missing");
  const caption = [title, synopsis, dates].join("\n\n");
  if (synopsis.length > CINEMA_TELEGRAM_SYNOPSIS_MAX || caption.length > CINEMA_TELEGRAM_CAPTION_MAX) {
    throw new Error("cinema_telegram_caption_too_long");
  }
  return caption;
}
