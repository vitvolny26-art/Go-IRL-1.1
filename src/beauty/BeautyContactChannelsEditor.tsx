import { useState } from "react";
import { BEAUTY_CONTACT_CHANNELS, beautyContactLink, type BeautyMasterContacts } from "./beautyMasterContacts";

const labels = { phone: "Телефон", viber: "Viber", whatsapp: "WhatsApp", telegram: "Telegram", instagram: "Instagram", messenger: "Messenger" };
const hints = { phone: "+420...", viber: "+420...", whatsapp: "+420...", telegram: "@username", instagram: "@username или instagram.com/...", messenger: "m.me/..." };

type Props = {
  contacts: BeautyMasterContacts;
  onChange: (contacts: BeautyMasterContacts) => void;
  onSaveDraft: () => void;
  onPublish: () => Promise<void>;
  publishing?: boolean;
};

/** Shared editor for all beauty professions. Publication is an explicit separate action. */
export function BeautyContactChannelsEditor({ contacts, onChange, onSaveDraft, onPublish, publishing = false }: Props) {
  const [error, setError] = useState("");
  const update = (channel: keyof BeautyMasterContacts, patch: Partial<BeautyMasterContacts[typeof channel]>) =>
    onChange({ ...contacts, [channel]: { ...contacts[channel], ...patch } });
  const invalid = BEAUTY_CONTACT_CHANNELS.filter(channel => contacts[channel].visible && contacts[channel].value.trim() && !beautyContactLink(channel, contacts[channel]));
  return (
    <section aria-label="Контакты мастера">
      <h3>Контакты и мессенджеры</h3>
      <p>Черновик сохраняется только на этом устройстве. Клиенты увидят лишь контакты, которые вы отдельно опубликуете.</p>
      {BEAUTY_CONTACT_CHANNELS.map(channel => (
        <div key={channel} className="beauty-contact-channel">
          <label htmlFor={`beauty-contact-${channel}`}>{labels[channel]}</label>
          <input id={`beauty-contact-${channel}`} value={contacts[channel].value} placeholder={hints[channel]}
            autoComplete="off" maxLength={256} onChange={event => update(channel, { value: event.target.value })} />
          <label>
            <input type="checkbox" checked={contacts[channel].visible}
              onChange={event => update(channel, { visible: event.target.checked })} />
            Показывать клиентам
          </label>
          {contacts[channel].visible && contacts[channel].value.trim() && !beautyContactLink(channel, contacts[channel]) && (
            <small role="alert">Проверьте формат контакта</small>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={onSaveDraft}>Сохранить на устройстве</button>
      <button type="button" disabled={publishing || invalid.length > 0}
        onClick={() => { setError(""); void onPublish().catch(() => setError("Не удалось опубликовать контакты")); }}>
        {publishing ? "Публикация…" : "Опубликовать выбранные контакты"}
      </button>
    </section>
  );
}
