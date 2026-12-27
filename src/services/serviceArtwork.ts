import manicureSheet from "../../images/services/sheets-9x16/s-01-manicure.webp";
import barberSheet from "../../images/services/sheets-9x16/s-02-barber.webp";
import massageSheet from "../../images/services/sheets-9x16/s-03-massage.webp";
import hairdresserSheet from "../../images/services/sheets-9x16/s-04-hairdresser.webp";

export const manicureArtwork = {
  card: "/services/cards-3x4/s-01-manicure.webp",
  sheet: "/services/sheets-9x16/s-01-manicure.webp",
  share: "/services/share-6x5/s-01-manicure.webp",
  icon: "/services/icons/s-01-manicure.webp",
  portfolio: "/services/portfolio-3x4/s-01-manicure.webp",
} as const;

export const barberArtwork = {
  card: "/services/cards-3x4/s-02-barber.webp",
  sheet: "/services/sheets-9x16/s-02-barber.webp",
  share: "/services/share-6x5/s-02-barber.webp",
  icon: "/services/icons/s-02-barber.webp",
  portfolio: "/services/cards-3x4/s-02-barber.webp",
} as const;

const isManicure = (serviceName: string) => /manicure|маникюр|манікюр|manik[uú]ra|strengthen(?:ing)? natural nails|укреплен.*натуральн.*ногт|зміцнен.*натуральн.*нігт|zpevněn.*přírodn.*neht|minimalist(?:ic)? design|минималистич.*дизайн|мінімалістич.*дизайн|minimalistick.*design/i.test(serviceName);
const isBarber = (serviceName: string) => /barber|barbershop|haircut|fade|beard trim|мужск.*стриж|стрижк|барбер|бород|чоловіч.*стриж|střih/i.test(serviceName);

const isMassage = (serviceName: string) => /\bmassage\b|masáž|masaz|masa[żz]|массаж|масаж|manual therapy|manuální terapie|manuálna terapia|terapia manualna|мануальн[а-яіїє]* терап/i.test(serviceName);

export type ServiceArtworkProfession = "nails" | "barber" | "massage" | "hairdresser";
export type ServiceArtwork = { readonly card: string; readonly sheet: string; readonly share: string; readonly icon: string; readonly portfolio: string };
export const massageArtwork = {
  card: "/services/cards-4x3/s-03-massage.webp",
  sheet: "/services/sheets-9x16/s-03-massage.webp",
  share: "/services/share-6x5/s-03-massage.webp",
  icon: "/services/icons/s-03-massage.webp",
  portfolio: "/services/cards-4x3/s-03-massage.webp",
} as const;

export const hairdresserArtwork = {
  card: "/services/cards-4x3/s-04-hairdresser.webp",
  sheet: "/services/sheets-9x16/s-04-hairdresser.webp",
  share: "/services/share-6x5/s-04-hairdresser.webp",
  icon: "/services/icons/s-04-hairdresser.webp",
  portfolio: "/services/cards-4x3/s-04-hairdresser.webp",
} as const;

export const serviceArtworkByProfession = { nails: manicureArtwork, barber: barberArtwork, massage: massageArtwork, hairdresser: hairdresserArtwork } satisfies Record<ServiceArtworkProfession, ServiceArtwork>;
export const resolveServiceArtwork = (profession: string | undefined, serviceName: string) => {
  if (profession === "nails" || profession === "barber" || profession === "massage" || profession === "hairdresser") return serviceArtworkByProfession[profession];
  // Compatibility only for directory rows created before public RPC exposes service_specialization.
  return getServiceArtwork(serviceName);
};

export const getServiceArtwork = (serviceName: string) => {
  if (isManicure(serviceName)) return manicureArtwork;
  // Legacy v3 directory rows do not carry profession. Match explicit hairdressing
  // terms before generic haircut/střih (which can also mean barbering).
  if (/women.s haircut|hair colou?ring|hair styling|blow.dry|hair care|женск.*стриж|окрашиван.*волос|укладк.*волос|уход.*волос|жіноч.*стриж|фарбуван.*волос|укладан.*волос|догляд.*волос|dámsk.*střih|barvení vlasů|foukaná|péče o vlasy|strzyżenie damskie|koloryzacja włosów|stylizacja włosów|pielęgnacja włosów|dámsky strih|farbenie vlasov|fúkaná|starostlivosť o vlasy/i.test(serviceName)) return hairdresserArtwork;
  if (isBarber(serviceName)) return barberArtwork;
  if (isMassage(serviceName)) return massageArtwork;
  return null;
};
