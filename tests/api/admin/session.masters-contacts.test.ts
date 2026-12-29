import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ handle: vi.fn(), deps: vi.fn(), admin: vi.fn() }));
vi.mock("../../../api/_shared/beauty-contact-publication.js", () => ({ handleBeautyContactPublication: mocks.handle }));
vi.mock("../../../api/_shared/beauty-contact-production.js", () => ({ productionBeautyContactDependencies: mocks.deps }));
vi.mock("../../../api/_shared/admin-authorization.js", () => ({ authorizeAdminRequest: mocks.admin, productionAdminAuthorizationDependencies: () => ({}) }));
vi.mock("../../../api/_shared/vercel-handler.js", () => ({ createVercelHandler: (fn: unknown) => fn }));
import { handleAdminSession } from "../../../api/admin/session.js";
const req = (method: string) => new Request("https://go-irl.fun/api/admin/session?probe=masters-contacts", { method });
describe("masters contacts dispatch", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.deps.mockReturnValue({}); });
  it("delegates GET and PUT without admin authorization", async () => {
    mocks.handle.mockResolvedValue(new Response("ok", { status: 200 }));
    expect((await handleAdminSession(req("GET"))).status).toBe(200);
    expect((await handleAdminSession(req("PUT"))).status).toBe(200);
    expect(mocks.handle).toHaveBeenCalledTimes(2);
    expect(mocks.admin).not.toHaveBeenCalled();
  });
  it("preserves 503 failure contract", async () => {
    mocks.handle.mockRejectedValue(new Error("synthetic"));
    const res = await handleAdminSession(req("GET"));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("contacts_unavailable");
  });
});