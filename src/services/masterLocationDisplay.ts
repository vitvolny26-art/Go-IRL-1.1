import { getCity } from "../config/cities";
import type { Language } from "../types";

/** Display only: keep the original address for maps, booking and persistence.
 * Strip a matching city at a separated edge, never a city token inside a street. */
export function masterLocationDisplay(publicLocation: string, cityId: string, language: Language) {
  const definition = getCity(cityId || "olomouc");
  const city = definition.name[language];
  const aliases = [...new Set(Object.values(definition.name))]
    .sort((a,b) => b.length-a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|");
  const separator = "[,·–—-]";
  let detail = publicLocation.trim()
    .replace(new RegExp(`^(?:${aliases})(?:\\s*${separator}\\s*|$)`,"iu"),"")
    .replace(new RegExp(`(?:\\s*${separator}\\s*|^)(?:${aliases})$`,"iu"),"")
    .trim();
  if (/^centrum$/iu.test(detail)) detail = "Centrum";
  return { city, detail, formatted: detail ? `${city}, ${detail}` : city };
}
