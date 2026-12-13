import type { Language } from "../types";
export const chatGPTDevOrigin = "https://go-irl-1-1-git-dev-int004a-cha-5468e9-vitvolny26-5251s-projects.vercel.app";
export function isChatGPTLinkVisible(flag: unknown, origin: string, trustedSession: boolean) {
  return flag === "true" && origin === chatGPTDevOrigin && trustedSession;
}
const copy: Record<Language, {hint: string; link: string}> = {
  ru: {hint: "Привязать ChatGPT к текущему аккаунту GO IRL. Новый аккаунт не создаётся.", link: "Подключить ChatGPT"},
  uk: {hint: "Прив’язати ChatGPT до поточного акаунта GO IRL. Новий акаунт не створюється.", link: "Підключити ChatGPT"},
  cs: {hint: "Propojte ChatGPT se stávajícím účtem GO IRL. Nový účet se nevytváří.", link: "Připojit ChatGPT"},
  en: {hint: "Link ChatGPT to your existing GO IRL account. No new account is created.", link: "Link ChatGPT"},
  pl: {hint: "Połącz ChatGPT z obecnym kontem GO IRL. Nowe konto nie zostanie utworzone.", link: "Połącz ChatGPT"},
  sk: {hint: "Prepojte ChatGPT s existujúcim účtom GO IRL. Nový účet sa nevytvára.", link: "Pripojiť ChatGPT"},
};
export function ChatGPTLinkSection({language, flag, origin, trustedSession}: {
  language: Language; flag: unknown; origin: string; trustedSession: boolean;
}) {
  if (!isChatGPTLinkVisible(flag, origin, trustedSession)) return null;
  const t = copy[language];
  // Native same-origin POST preserves the server's HttpOnly cookie and 303 flow.
  // Never send the frontend access token in a form, query string or client storage.
  // The unmounted DEV backend independently verifies the canonical cookie.
  return (
    <div className="profile-security-provider" data-provider="chatgpt">
      <span><strong>ChatGPT</strong><small>{t.hint}</small></span>
      <form method="post" action="/auth/openai/start">
        <button type="submit">{t.link}</button>
      </form>
    </div>
  );
}
