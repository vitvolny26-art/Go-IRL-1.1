const forceLaunchStorageKey = "go-irl-force-launch-once";

export const requestLaunchSurface = () => {
  try {
    sessionStorage.setItem(forceLaunchStorageKey, "1");
  } catch {
    // Navigation still falls back to the regular root route.
  }
};

// The independent City Posters entry must inspect this without consuming it before main starts.
export const hasLaunchSurfaceRequest = () => {
  try { return sessionStorage.getItem(forceLaunchStorageKey) === "1"; } catch { return false; }
};

export const consumeLaunchSurfaceRequest = () => {
  try {
    const requested = sessionStorage.getItem(forceLaunchStorageKey) === "1";
    if (requested) sessionStorage.removeItem(forceLaunchStorageKey);
    return requested;
  } catch {
    return false;
  }
};
