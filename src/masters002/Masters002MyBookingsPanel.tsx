import { useEffect, useState } from "react";
import type { BeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountScope";

type LocalBooking = { id: string; service: string; startsAt: string; endsAt: string; status: string };
const key = (scope: BeautyWorkspaceScope) => `go-irl:masters002:local-bookings:v1:${scope.key}`;

export function Masters002MyBookingsPanel({ scope }: { scope: BeautyWorkspaceScope }) {
  const [bookings, setBookings] = useState<LocalBooking[]>(() => {
    try { const value: unknown = JSON.parse(localStorage.getItem(key(scope)) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
  });
  useEffect(() => { localStorage.setItem(key(scope), JSON.stringify(bookings)); }, [bookings, scope]);
  return <section className="masters002-my-bookings" aria-labelledby="masters002-my-bookings-title">
    <h2 id="masters002-my-bookings-title">Мои записи</h2>
    <p>Локальный календарь записей мастера. В платформу не передаются имена, контакты или заметки.</p>
    {bookings.length === 0 ? <p>Записей пока нет.</p> : <ul>{bookings.map((booking) => <li key={booking.id}><strong>{booking.service}</strong><span> · {new Date(booking.startsAt).toLocaleString()}</span><small> · {booking.status}</small></li>)}</ul>}
  </section>;
}
