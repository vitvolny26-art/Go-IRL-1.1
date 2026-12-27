import type { Language } from "../types";

export type ServicePriceKind = "fixed" | "from";
export const normalizeServicePriceKind = (value: unknown): ServicePriceKind | undefined =>
  value === "fixed" || value === "from" ? value : undefined;
const copy = {
  ru: { from: "от", initial: "Цена от", final: "Окончательная цена", note: "Это начальная цена. Мастер укажет окончательную стоимость при подтверждении заявки.", manual: "Для услуг с ценой «от» выберите полуавтоматическую запись (подтверждение мастером).", enter: "Введите окончательную цену не ниже начальной." },
  uk: { from: "від", initial: "Ціна від", final: "Остаточна ціна", note: "Це початкова ціна. Майстер вкаже остаточну вартість при підтвердженні заявки.", manual: "Для послуг з ціною «від» оберіть напівавтоматичний запис (підтвердження майстром).", enter: "Введіть остаточну ціну не нижче початкової." },
  cs: { from: "od", initial: "Cena od", final: "Konečná cena", note: "Jde o počáteční cenu. Konečnou cenu určí profesionál při potvrzení žádosti.", manual: "Služby s cenou od vyžadují poloautomatickou rezervaci s potvrzením profesionála.", enter: "Zadejte konečnou cenu alespoň ve výši počáteční ceny." },
  en: { from: "from", initial: "Starting price", final: "Final price", note: "This is a starting price. The professional will set the final price when confirming your request.", manual: "Services with starting prices require semi-automatic booking with professional confirmation.", enter: "Enter a final price no lower than the starting price." },
  pl: { from: "od", initial: "Cena od", final: "Cena końcowa", note: "To cena początkowa. Specjalista ustali cenę końcową przy potwierdzeniu rezerwacji.", manual: "Usługi z ceną od wymagają półautomatycznej rezerwacji z potwierdzeniem specjalisty.", enter: "Wpisz cenę końcową nie niższą od ceny początkowej." },
  sk: { from: "od", initial: "Cena od", final: "Konečná cena", note: "Ide o počiatočnú cenu. Konečnú cenu určí profesionál pri potvrdení žiadosti.", manual: "Služby s cenou od vyžadujú poloautomatickú rezerváciu s potvrdením profesionála.", enter: "Zadajte konečnú cenu aspoň vo výške počiatočnej ceny." },
} satisfies Record<Language, Record<string,string>>;
export const serviceQuoteCopy = (language: Language) => copy[language];
export const formatServicePrice = (priceCzk: number, currency: string, kind: ServicePriceKind | undefined, language: Language) =>
  `${kind === "from" ? copy[language].from + " " : ""}${priceCzk} ${currency}`;
export const validFinalQuote = (value: string | number, start: number) => {
  if (typeof value === "string" && !/^\d+$/.test(value.trim())) return false;
  const amount = Number(value);
  return Number.isInteger(start) && start > 0 && Number.isInteger(amount) && amount >= start && amount <= 100000;
};
export const optionalQuoteAmount = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 100000 ? value : undefined;
