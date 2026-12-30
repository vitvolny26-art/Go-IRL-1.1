export function closeOfferDetail(history: Pick<History, "state" | "back" | "replaceState">, currentUrl: string): "back" | "replaced" | null {
  const url = new URL(currentUrl, "https://go-irl.invalid");
  if (url.pathname.replace(/\/+$/, "") !== "/offers" || !url.searchParams.get("event")) return null;
  if (history.state?.goIrlOfferDetailFromList === true) {
    history.back();
    return "back";
  }
  url.searchParams.delete("event");
  history.replaceState({ ...history.state, goIrlOfferDetailFromList: false }, "", url.pathname + url.search + url.hash);
  return "replaced";
}

export function openOfferDetail(history: Pick<History, "state" | "pushState">, href: string) {
  history.pushState({ ...history.state, goIrlOfferDetailFromList: true }, "", href);
}
