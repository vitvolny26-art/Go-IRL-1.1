import { sanitizePublishedBeautyContacts, type PublishedBeautyContact } from "./beautyPublishedContacts";

const names = { phone: "Позвонить", viber: "Viber", whatsapp: "WhatsApp", telegram: "Telegram", instagram: "Instagram", messenger: "Messenger" };

export function BeautyPublicContactButtons({ contacts }: { contacts: readonly PublishedBeautyContact[] }) {
  const links = sanitizePublishedBeautyContacts(contacts);
  if (!links.length) return null;
  return (
    <nav aria-label="Контакты мастера" className="beauty-public-contact-buttons">
      {links.map(({ channel, href }) => (
        <a key={channel} href={href} rel="noopener noreferrer" target={channel === "phone" ? undefined : "_blank"}>
          {names[channel]}
        </a>
      ))}
    </nav>
  );
}
