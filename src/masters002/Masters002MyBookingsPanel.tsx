import { useEffect, useState } from "react";
import type { BeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountScope";
import { loadMasters002LocalCards } from "./privateClientStorage";
import { loadMasters002Dispatches } from "./technicalDispatchRepository";
import { supabase } from "../supabase";

type LocalBooking = { id: string; service: string; startsAt: string; endsAt: string; status: string };
const key = (scope: BeautyWorkspaceScope) => `go-irl:masters002:local-bookings:v1:${scope.key}`;

export function Masters002MyBookingsPanel({ scope }: { scope: BeautyWorkspaceScope }) {
  const [manualBookings, setManualBookings] = useState<LocalBooking[]>(() => {
    try { const value: unknown = JSON.parse(localStorage.getItem(key(scope)) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
  });
  useEffect(() => {
    let active = true;
    void loadMasters002Dispatches(supabase).then((dispatches) => {
      if (!active) return;
      const technicalBookings = dispatches.map((dispatch) => ({ id: dispatch.bookingId, service: dispatch.serviceId, startsAt: dispatch.startsAtUtc, endsAt: dispatch.endsAtUtc, status: dispatch.status }));
      setManualBookings((current) => [...technicalBookings, ...current.filter((booking) => !technicalBookings.some((item) => item.id === booking.id))]);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const receivedBookings = loadMasters002LocalCards().filter((card) => card.envelope.masterId === scope.key).map((card) => ({ id: card.envelope.bookingId, service: card.envelope.serviceId, startsAt: card.envelope.startsAtUtc, endsAt: card.envelope.endsAtUtc, status: card.envelope.status }));
  const bookings = [...receivedBookings, ...manualBookings.filter((booking) => !receivedBookings.some((received) => received.id === booking.id))];
  useEffect(() => { localStorage.setItem(key(scope), JSON.stringify(manualBookings)); }, [manualBookings, scope]);
  return <section className="masters002-my-bookings" aria-labelledby="masters002-my-bookings-title">
    <h2 id="masters002-my-bookings-title">Мои записи</h2>
    <p>Локальный календарь записей мастера. В платформу не передаются имена, контакты или заметки.</p>
    {bookings.length === 0 ? <p>Записей пока нет.</p> : <ul>{bookings.map((booking) => <li key={booking.id}><strong>{booking.service}</strong><span> · {new Date(booking.startsAt).toLocaleString()}</span><small> · {booking.status}</small></li>)}</ul>}
  </section>;
}
