import { useState } from "react";
import { LogOut } from "lucide-react";
import type { Language } from "../types";

const signOutCopy: Record<Language, { label: string; failed: string }> = {
  ru: { label: "Выйти из аккаунта", failed: "Не удалось выйти. Попробуйте ещё раз." },
  uk: { label: "Вийти з акаунта", failed: "Не вдалося вийти. Спробуйте ще раз." },
  cs: { label: "Odhlásit se", failed: "Odhlášení se nezdařilo. Zkuste to znovu." },
  en: { label: "Sign out", failed: "Could not sign out. Try again." },
  pl: { label: "Wyloguj się", failed: "Nie udało się wylogować. Spróbuj ponownie." },
  sk: { label: "Odhlásiť sa", failed: "Odhlásenie zlyhalo. Skúste to znova." },
};

export function GoIrlSignOutButton({ language, disabled, onSignOut }: {
  language: Language;
  disabled?: boolean;
  onSignOut: () => Promise<void>;
}) {
  const signOut = signOutCopy[language];
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const runSignOut = async () => {
    if (disabled || signingOut) return;
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      await onSignOut();
    } catch {
      setSignOutFailed(true);
      setSigningOut(false);
    }
  };
  return <>
    <button className="profile-sign-out" type="button" disabled={disabled || signingOut} onClick={() => void runSignOut()}>
      <LogOut size={16} aria-hidden="true" />{signOut.label}
    </button>
    {signOutFailed && <p role="alert">{signOut.failed}</p>}
  </>;
}
