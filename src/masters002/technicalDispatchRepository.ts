import { assertMasters002TechnicalBooking, type Masters002TechnicalBooking } from "./technicalBookingContract";

type RpcClient = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };

export const loadMasters002Dispatches = async (
  masterId: string,
  client: RpcClient,
): Promise<Masters002TechnicalBooking[]> => {
  const response = await client.rpc("go_irl_masters002_list_dispatches", { p_master_id: masterId });
  if (response.error) throw response.error;
  if (!Array.isArray(response.data)) return [];
  return response.data.map(assertMasters002TechnicalBooking);
};

export const receiveMasters002Dispatches = async (
  masterId: string,
  client: RpcClient,
  receive: (booking: Masters002TechnicalBooking) => void,
): Promise<number> => {
  const bookings = await loadMasters002Dispatches(masterId, client);
  bookings.forEach((booking) => receive(booking));
  return bookings.length;
};
