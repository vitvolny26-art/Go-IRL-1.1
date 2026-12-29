import {useEffect,useRef} from "react";
import { sanitizePublishedBeautyContacts, type PublishedBeautyContact } from "./beautyPublishedContacts";

const names = { phone: "Позвонить", viber: "Viber", whatsapp: "WhatsApp", telegram: "Telegram", instagram: "Instagram", messenger: "Messenger" };

export function BeautyPublicContactButtons({ contacts }: { contacts: readonly PublishedBeautyContact[] }) {
  const links = sanitizePublishedBeautyContacts(contacts);
  const viberLink=useRef<HTMLAnchorElement>(null);
  const viberHref=links.find(link=>link.channel==="viber")?.href;
  useEffect(()=>{
    // The CRM accepts only HTTPS. Its first-party link contains no phone,
    // resolves this profile's *published* Viber URI, and focuses the direct
    // chat button without trying to silently launch an external app.
    if(!viberHref||!window.location.pathname.startsWith("/master/")||new URLSearchParams(window.location.search).get("contact")!=="viber")return;
    viberLink.current?.scrollIntoView({block:"center"});
    viberLink.current?.focus({preventScroll:true});
  },[viberHref]);
  if (!links.length) return null;
  return (
    <nav aria-label="Контакты мастера" className="beauty-public-contact-buttons">
      {links.map(({ channel, href }) => (
        <a key={channel} ref={channel==="viber"?viberLink:undefined} href={href} rel="noopener noreferrer" target={channel === "phone" ? undefined : "_blank"}>
          {names[channel]}
        </a>
      ))}
    </nav>
  );
}
