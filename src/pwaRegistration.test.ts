import { describe, expect, it, vi } from "vitest";
import { schedulePwaRegistration } from "./pwaRegistration";

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));
function fixture() {
  const update = vi.fn().mockResolvedValue(undefined);
  const register = vi.fn().mockResolvedValue({ update });
  const listeners: Array<() => void> = [];
  const addEventListener = vi.fn((_type: "load", listener: () => void, options: { once: true }) => {
    expect(options.once).toBe(true);
    listeners.push(listener);
  });
  return { serviceWorker: { register }, loadTarget: { addEventListener }, register, update, listeners, addEventListener };
}

describe("PWA startup registration", () => {
  it("registers immediately if the lazy entry is loaded after window.load", async () => {
    const f = fixture();
    schedulePwaRegistration({ readyState: "complete" }, f.loadTarget, f.serviceWorker);
    expect(f.register).toHaveBeenCalledExactlyOnceWith("/service-worker.js", { updateViaCache: "none" });
    expect(f.addEventListener).not.toHaveBeenCalled();
    await flush();
    expect(f.update).toHaveBeenCalledTimes(1);
  });

  for (const readyState of ["loading", "interactive"] as const) {
    it(`waits for load once from ${readyState}`, async () => {
      const f = fixture();
      schedulePwaRegistration({ readyState }, f.loadTarget, f.serviceWorker);
      expect(f.register).not.toHaveBeenCalled();
      expect(f.addEventListener).toHaveBeenCalledExactlyOnceWith("load", expect.any(Function), { once: true });
      f.listeners[0]();
      f.listeners[0]();
      await flush();
      expect(f.register).toHaveBeenCalledTimes(1);
      expect(f.update).toHaveBeenCalledTimes(1);
    });
  }

  it("does not attempt registration on unsupported clients", () => {
    const f = fixture();
    schedulePwaRegistration({ readyState: "complete" }, f.loadTarget);
    expect(f.addEventListener).not.toHaveBeenCalled();
    expect(f.register).not.toHaveBeenCalled();
  });

  it("does not crash the application if registration or update rejects", async () => {
    const first = fixture();
    first.register.mockRejectedValue(new Error("registration unavailable"));
    expect(() => schedulePwaRegistration({ readyState: "complete" }, first.loadTarget, first.serviceWorker)).not.toThrow();
    await flush();
    expect(first.update).not.toHaveBeenCalled();

    const second = fixture();
    second.update.mockRejectedValue(new Error("offline"));
    expect(() => schedulePwaRegistration({ readyState: "complete" }, second.loadTarget, second.serviceWorker)).not.toThrow();
    await flush();
    expect(second.register).toHaveBeenCalledTimes(1);
    expect(second.update).toHaveBeenCalledTimes(1);
  });
});
