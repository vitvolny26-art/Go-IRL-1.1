import { describe, expect, it, vi } from "vitest";
import { startPwaRegistration } from "./pwaRegistration";
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function fixture() {
  const update = vi.fn().mockResolvedValue(undefined);
  const register = vi.fn().mockResolvedValue({ update });
  const listeners: Array<() => void> = [];
  const worker = {
    register,
    controller: null as ServiceWorker | null,
    addEventListener: vi.fn((_type: string, listener: () => void) => { listeners.push(listener); }),
  };
  const cache = { match: vi.fn().mockResolvedValue(undefined) };
  const publish = vi.fn();
  return { worker, cache, register, update, listeners, publish };
}
describe("PWA early startup and readiness", () => {
  it("registers without waiting for window.load or a lazy route", async () => {
    const f = fixture();
    const pending = startPwaRegistration(f.worker, f.cache, f.publish);
    expect(f.register).toHaveBeenCalledExactlyOnceWith("/service-worker.js", { updateViaCache: "none" });
    await pending;
    expect(f.update).toHaveBeenCalledTimes(1);
    expect(f.publish).toHaveBeenLastCalledWith("preparing");
  });
  it("does not claim ready without both a controlling worker and the offline shell", async () => {
    const f = fixture();
    await startPwaRegistration(f.worker, f.cache, f.publish);
    f.worker.controller = {} as ServiceWorker;
    f.listeners[0]();
    await flush();
    expect(f.publish).toHaveBeenLastCalledWith("unavailable");
    f.cache.match.mockResolvedValue({ ok: true });
    f.listeners[0]();
    await flush();
    expect(f.cache.match).toHaveBeenLastCalledWith("/offline.html", { cacheName: "go-irl-offline-v7" });
    expect(f.publish).toHaveBeenLastCalledWith("ready");
  });
  it("reports unavailable without worker or storage support", async () => {
    const f = fixture();
    await startPwaRegistration(undefined, f.cache, f.publish);
    await startPwaRegistration(f.worker, undefined, f.publish);
    expect(f.publish).toHaveBeenLastCalledWith("unavailable");
    expect(f.register).not.toHaveBeenCalled();
  });
  it("keeps ready if update fails but the existing shell works", async () => {
    const f = fixture();
    f.worker.controller = {} as ServiceWorker;
    f.cache.match.mockResolvedValue({ ok: true });
    f.update.mockRejectedValue(new Error("offline"));
    await startPwaRegistration(f.worker, f.cache, f.publish);
    expect(f.publish).toHaveBeenLastCalledWith("ready");
  });
  it("reports failed registration and storage without crashing", async () => {
    const f = fixture();
    f.register.mockRejectedValue(new Error("registration unavailable"));
    await startPwaRegistration(f.worker, f.cache, f.publish);
    expect(f.publish).toHaveBeenLastCalledWith("unavailable");
    expect(f.update).not.toHaveBeenCalled();
  });
});
