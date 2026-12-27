import { useEffect, useState } from "react";
import type { BeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountScope";
import { loadMasters002LocalCards } from "./privateClientStorage";

type LocalBooking = { id: string; service: string; startsAt: string; endsAt: string; status: string };
const key = (scope: BeautyWorkspaceScope) => `go-irl:masters002:local-bookings:v1:${scope.key}`;

export function Masters002MyBookingsPanel({ scope }: { scope: BeautyWorkspaceScope }) {
  const [manualBookings] = useState<LocalBooking[]>(() => {
    try { const value: unknown = JSON.parse(localStorage.getItem(key(scope)) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
  });
  const receivedBookings = loadMasters002LocalCards().filter((card) => card.envelope.masterId === scope.key).map((card) => ({ id: card.envelope.bookingId, service: card.envelope.serviceId, startsAt: card.envelope.startsAtUtc, endsAt: card.envelope.endsAtUtc, status: card.envelope.status }));
  const bookings = [...receivedBookings, ...manualBookings.filter((booking) => !receivedBookings.some((received) => received.id === booking.id))];
  useEffect(() => { localStorage.setItem(key(scope), JSON.stringify(manualBookings)); }, [manualBookings, scope]);
  return <details className="masters002-my-bookings" aria-labelledby="masters002-my-bookings-title">
    <summary id="masters002-my-bookings-title">Мои записи <span className="masters002-panel-count">{bookings.length}</span></summary>
    <p>Локальный календарь записей мастера. В платформу не передаются имена, контакты или заметки.</p>
    {bookings.length === 0 ? <p>Записей пока нет.</p> : <ul>{bookings.map((booking) => <li key={booking.id}><strong>{booking.service}</strong><span> · {new Date(booking.startsAt).toLocaleString()}</span><small> · {booking.status}</small></li>)}</ul>}
  </details>;
}
