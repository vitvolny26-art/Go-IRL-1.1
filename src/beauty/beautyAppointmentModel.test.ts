import { describe, expect, it } from "vitest";
import {
  canTransitionBeautyAppointment,
  hasConfirmedAppointmentConflict,
  transitionBeautyAppointment,
  type BeautyAppointment,
} from "./beautyAppointmentModel";

const base: BeautyAppointment = {
  id: "a-1",
  profileId: "p-1",
  clientName: "Client",
  clientContact: "telegram:test",
  serviceId: "massage-1",
  serviceNameSnapshot: "Massage",
  priceCzkSnapshot: 1000,
  durationMinutesSnapshot: 60,
  startsAt: "2026-12-27T13:00:00+01:00",
  endsAt: "2026-12-27T14:00:00+01:00",
  status: "pending_confirmation",
  source: "public",
  createdAt: "2026-12-26T10:00:00Z",
  updatedAt: "2026-12-26T10:00:00Z",
};

describe("beauty appointment lifecycle", () => {
  it("confirms a pending request", () => {
    expect(canTransitionBeautyAppointment("pending_confirmation", "confirm")).toBe(true);
    expect(transitionBeautyAppointment(base, "confirm", "2026-12-26T11:00:00Z").status).toBe("confirmed");
  });

  it("rejects invalid terminal transitions", () => {
    expect(canTransitionBeautyAppointment("cancelled", "confirm")).toBe(false);
    expect(() => transitionBeautyAppointment({ ...base, status: "cancelled" }, "confirm")).toThrow();
  });

  it("blocks overlap only for confirmed appointments of the same master", () => {
    expect(hasConfirmedAppointmentConflict(
      { profileId: "p-1", startsAt: "2026-12-27T13:30:00+01:00", endsAt: "2026-12-27T14:30:00+01:00" },
      [{ ...base, status: "confirmed" }],
    )).toBe(true);
    expect(hasConfirmedAppointmentConflict(
      { profileId: "p-2", startsAt: "2026-12-27T13:30:00+01:00", endsAt: "2026-12-27T14:30:00+01:00" },
      [{ ...base, status: "confirmed" }],
    )).toBe(false);
  });
});
