import { assertMasters002TechnicalBooking, type Masters002TechnicalBooking } from "./technicalBookingContract";

type RpcClient = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };

export const loadMasters002Dispatches = async (
  client: RpcClient,
): Promise<Masters002TechnicalBooking[]> => {
  const response = await client.rpc("go_irl_masters002_list_dispatches", {});
  if (response.error) throw response.error;
  if (!Array.isArray(response.data)) return [];
  return response.data.map((item) => {
    const row = item as Record<string, unknown>;
    return assertMasters002TechnicalBooking({
      bookingId: row.bookingId ?? row.booking_id,
      clientId: row.clientId ?? row.client_id,
      masterId: row.masterId ?? row.master_id,
      serviceId: row.serviceId ?? row.service_id,
      startsAtUtc: row.startsAtUtc ?? row.starts_at_utc ?? row.starts_at,
      endsAtUtc: row.endsAtUtc ?? row.ends_at_utc ?? row.ends_at,
      status: row.status,
      updatedAtUtc: row.updatedAtUtc ?? row.updated_at_utc ?? row.updated_at,
    });
  });
};

export const receiveMasters002Dispatches = async (
  client: RpcClient,
  receive: (booking: Masters002TechnicalBooking) => void,
): Promise<number> => {
  const bookings = await loadMasters002Dispatches(client);
  bookings.forEach((booking) => receive(booking));
  return bookings.length;
};
