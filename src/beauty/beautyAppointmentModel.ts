export const beautyAppointmentStatuses = [
  "requested",
  "pending_confirmation",
  "confirmed",
  "rejected",
  "cancelled",
  "completed",
  "no_show",
] as const;

export type BeautyAppointmentStatus = (typeof beautyAppointmentStatuses)[number];

export type BeautyAppointment = {
  id: string;
  profileId: string;
  clientName: string;
  clientContact: string;
  serviceId: string;
  serviceNameSnapshot: string;
  priceCzkSnapshot: number;
  durationMinutesSnapshot: number;
  startsAt: string;
  endsAt: string;
  status: BeautyAppointmentStatus;
  source: "public" | "master" | "import";
  createdAt: string;
  updatedAt: string;
  googleEventId?: string;
};

export type BeautyAppointmentAction =
  | "submit"
  | "confirm"
  | "reject"
  | "cancel"
  | "reschedule"
  | "complete"
  | "mark_no_show";

const transitions: Record<BeautyAppointmentStatus, Partial<Record<BeautyAppointmentAction, BeautyAppointmentStatus>>> = {
  requested: { submit: "pending_confirmation", confirm: "confirmed", reject: "rejected", cancel: "cancelled" },
  pending_confirmation: { confirm: "confirmed", reject: "rejected", cancel: "cancelled" },
  confirmed: { cancel: "cancelled", complete: "completed", mark_no_show: "no_show", reschedule: "pending_confirmation" },
  rejected: {},
  cancelled: {},
  completed: {},
  no_show: {},
};

export const canTransitionBeautyAppointment = (
  status: BeautyAppointmentStatus,
  action: BeautyAppointmentAction,
): boolean => Boolean(transitions[status][action]);

export const transitionBeautyAppointment = (
  appointment: BeautyAppointment,
  action: BeautyAppointmentAction,
  now = new Date().toISOString(),
): BeautyAppointment => {
  const nextStatus = transitions[appointment.status][action];
  if (!nextStatus) throw new Error(`appointment_transition_not_allowed:${appointment.status}:${action}`);
  return { ...appointment, status: nextStatus, updatedAt: now };
};

export const appointmentsOverlap = (
  left: Pick<BeautyAppointment, "startsAt" | "endsAt">,
  right: Pick<BeautyAppointment, "startsAt" | "endsAt">,
): boolean => new Date(left.startsAt).getTime() < new Date(right.endsAt).getTime()
  && new Date(right.startsAt).getTime() < new Date(left.endsAt).getTime();

export const hasConfirmedAppointmentConflict = (
  candidate: Pick<BeautyAppointment, "profileId" | "startsAt" | "endsAt">,
  existing: BeautyAppointment[],
): boolean => existing.some((appointment) =>
  appointment.profileId === candidate.profileId
  && appointment.status === "confirmed"
  && appointmentsOverlap(candidate, appointment)
);

export const publicBookingStatusCopy = {
  requested: "Заявка отправлена",
  pending_confirmation: "Ожидает подтверждения мастера",
  confirmed: "Запись подтверждена",
  rejected: "Заявка отклонена",
  cancelled: "Запись отменена",
  completed: "Сеанс завершён",
  no_show: "Клиент не пришёл",
} as const;
