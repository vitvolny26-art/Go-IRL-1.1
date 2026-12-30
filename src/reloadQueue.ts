/**
 * Shares reloads between callers. A call made during a running reload waits for one more
 * run, so it always sees data read after the call. A run that hangs longer than `staleMs`
 * no longer holds others back.
 */
export const createReloadQueue = (load: () => Promise<void>, staleMs: number, now: () => number = Date.now) => {
  let running: Promise<void> | null = null;
  let runningSince = 0;
  let queued: Promise<void> | null = null;

  const start = () => {
    const run: Promise<void> = load().finally(() => {
      if (running === run) running = null;
    });
    running = run;
    runningSince = now();
    return run;
  };

  return (): Promise<void> => {
    if (!running) return start();
    if (now() - runningSince >= staleMs) {
      queued = null;
      return start();
    }
    if (!queued) {
      const next: Promise<void> = running.catch(() => undefined).then(() => {
        if (queued === next) queued = null;
        return start();
      });
      queued = next;
    }
    return queued;
  };
};
