import { isTrustedAuthReady } from "../authSession";
import type { Language } from "../types";

/** On deployed surfaces a legacy/demo identity cannot unlock the catalog. */
export const isGuestServicesPreview = () =>
  typeof window !== "undefined" && !isTrustedAuthReady()
  && (!import.meta.env.DEV || (typeof document !== "undefined" && document.documentElement.classList.contains("go-irl-guest-app")));

export const serviceGuestCopy = {
  ru: { badge: "ТЕСТ · ПРИМЕР", title: "Пример карточки мастера", service: "Стрижка и укладка", duration: "45 мин", price: "500 Kč", sample: "Условные данные", prompt: "Чтобы увидеть настоящих мастеров и записаться, зарегистрируйтесь или подтвердите личность.", google: "Войти через Google", telegram: "Войти через Telegram", error: "Не удалось начать вход", category: "Примеры услуг · Войдите, чтобы увидеть мастеров" },
  uk: { badge: "ТЕСТ · ПРИКЛАД", title: "Приклад картки майстра", service: "Стрижка та укладання", duration: "45 хв", price: "500 Kč", sample: "Умовні дані", prompt: "Щоб побачити справжніх майстрів і записатися, зареєструйтеся або підтвердьте особу.", google: "Увійти через Google", telegram: "Увійти через Telegram", error: "Не вдалося почати вхід", category: "Приклади послуг · Увійдіть, щоб побачити майстрів" },
  cs: { badge: "TEST · UKÁZKA", title: "Ukázka profilu specialisty", service: "Střih a styling", duration: "45 min", price: "500 Kč", sample: "Ilustrační údaje", prompt: "Chcete-li vidět skutečné specialisty a objednat se, zaregistrujte se nebo ověřte svou totožnost.", google: "Přihlásit přes Google", telegram: "Přihlásit přes Telegram", error: "Přihlášení se nepodařilo spustit", category: "Ukázky služeb · Přihlaste se pro zobrazení specialistů" },
  en: { badge: "TEST · EXAMPLE", title: "Example professional card", service: "Haircut and styling", duration: "45 min", price: "500 Kč", sample: "Illustrative data", prompt: "Register or verify your identity to discover real professionals and make a booking.", google: "Sign in with Google", telegram: "Sign in with Telegram", error: "Could not start sign-in", category: "Service examples · Sign in to see professionals" },
  pl: { badge: "TEST · PRZYKŁAD", title: "Przykładowa karta specjalisty", service: "Strzyżenie i stylizacja", duration: "45 min", price: "500 Kč", sample: "Dane przykładowe", prompt: "Zarejestruj się lub potwierdź tożsamość, aby zobaczyć specjalistów i umówić wizytę.", google: "Zaloguj przez Google", telegram: "Zaloguj przez Telegram", error: "Nie udało się rozpocząć logowania", category: "Przykłady usług · Zaloguj się, aby zobaczyć specjalistów" },
  sk: { badge: "TEST · UKÁŽKA", title: "Ukážková karta odborníka", service: "Strih a styling", duration: "45 min", price: "500 Kč", sample: "Ilustračné údaje", prompt: "Ak chcete vidieť skutočných odborníkov a objednať sa, zaregistrujte sa alebo overte svoju totožnosť.", google: "Prihlásiť cez Google", telegram: "Prihlásiť cez Telegram", error: "Prihlásenie sa nepodarilo spustiť", category: "Ukážky služieb · Prihláste sa pre zobrazenie odborníkov" },
} satisfies Record<Language, Record<string, string>>;
