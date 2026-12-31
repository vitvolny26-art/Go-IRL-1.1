import type { ServicesProfessional } from "./servicesProfessionalDirectory";

/** Match profile preferences against stable catalog specialization, never translated service labels. */
export const filterProfessionalsForYou = (
  professionals: readonly ServicesProfessional[],
  preferences: readonly string[],
): ServicesProfessional[] => {
  if (preferences.length === 0) return [...professionals];
  const normalized = new Set(preferences.map((value) => value.trim().toLowerCase()));
  const matches = professionals.filter((professional) => {
    const profession = professional.profession;
    if (profession === "massage" && (normalized.has("массаж") || normalized.has("massage"))) return true;
    if ((profession === "hairdresser" || profession === "barber") && (normalized.has("волосы") || normalized.has("hair"))) return true;
    if (profession === "nails" && (normalized.has("маникюр") || normalized.has("manicure"))) return true;
    return preferences.some((value) => professional.serviceName.toLocaleLowerCase().includes(value.toLocaleLowerCase()));
  });
  // A stale preference must not make an otherwise populated public catalog look empty.
  return matches.length ? matches : [...professionals];
};
