import { LogOut, RefreshCw } from "lucide-react";
import type { Language } from "../types";

const copy: Record<Language, { signOut: string; switchAccount: string }> = {
  ru: { signOut: "Выйти из аккаунта", switchAccount: "Сменить аккаунт" },
  uk: { signOut: "Вийти з акаунта", switchAccount: "Змінити акаунт" },
  cs: { signOut: "Odhlásit se", switchAccount: "Změnit účet" },
  en: { signOut: "Sign out", switchAccount: "Switch account" },
  pl: { signOut: "Wyloguj się", switchAccount: "Zmień konto" },
  sk: { signOut: "Odhlásiť sa", switchAccount: "Zmeniť účet" },
};

export function MasterWorkspaceAccountActions({
  language,
  onSignOut,
  onSwitchAccount,
}: {
  language: Language;
  onSignOut: () => Promise<void>;
  onSwitchAccount: () => Promise<void>;
}) {
  const labels = copy[language];
  return (
    <div className="master-workspace-account-actions" aria-label="Account actions">
      <button type="button" onClick={() => void onSwitchAccount()}>
        <RefreshCw size={16} aria-hidden="true" />{labels.switchAccount}
      </button>
      <button type="button" onClick={() => void onSignOut()}>
        <LogOut size={16} aria-hidden="true" />{labels.signOut}
      </button>
    </div>
  );
}
