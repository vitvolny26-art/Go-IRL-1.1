import { useState } from "react";
import { beautyContactLink, type BeautyMasterContacts } from "./beautyMasterContacts";

const channels = ["viber", "whatsapp", "telegram", "messenger"] as const;
const labels = { viber: "Viber", whatsapp: "WhatsApp", telegram: "Telegram", messenger: "Messenger" };
const hints = { viber: "+420...", whatsapp: "+420...", telegram: "@username или +380...", messenger: "m.me/..." };

type Props = {
  contacts: BeautyMasterContacts;
  onChange: (contacts: BeautyMasterContacts) => void;
  onPublish: () => Promise<void>;
  publishing?: boolean;
  disabled?: boolean;
};

/** Shared editor for all beauty professions. Publication is an explicit separate action. */
export function BeautyContactChannelsEditor({ contacts, onChange, onPublish, publishing = false, disabled = false }: Props) {
  const [error, setError] = useState("");
  const update = (channel: keyof BeautyMasterContacts, patch: Partial<BeautyMasterContacts[typeof channel]>) =>
    onChange({ ...contacts, [channel]: { ...contacts[channel], ...patch } });
  const invalid = channels.filter(channel => contacts[channel].visible && contacts[channel].value.trim() && !beautyContactLink(channel, contacts[channel]));
  return (
    <section aria-label="Контакты мастера">
      <h3>Контакты и мессенджеры</h3>
      <p>Укажите мессенджеры и нажмите «Сохранить». Отмеченные контакты появятся на публичной странице.</p>
      {channels.map(channel => (
        <div key={channel} className="beauty-contact-channel">
          <label htmlFor={`beauty-contact-${channel}`}>{labels[channel]}</label>
          <input id={`beauty-contact-${channel}`} value={contacts[channel].value} placeholder={hints[channel]}
            autoComplete="off" maxLength={256} disabled={disabled || publishing} onChange={event => update(channel, { value: event.target.value })} />
          <label>
            <input type="checkbox" checked={contacts[channel].visible} disabled={disabled || publishing}
              onChange={event => update(channel, { visible: event.target.checked })} />
            Показывать клиентам
          </label>
          {contacts[channel].visible && contacts[channel].value.trim() && !beautyContactLink(channel, contacts[channel]) && (
            <small role="alert">Проверьте формат контакта</small>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={disabled || publishing || invalid.length > 0}
        onClick={() => { setError(""); void onPublish().catch(() => setError("Не удалось опубликовать контакты")); }}>
        {publishing ? "Сохранение…" : "Сохранить контакты"}
      </button>
    </section>
  );
}
