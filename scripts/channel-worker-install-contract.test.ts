import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
describe("channel worker installer", () => {
  it("uses exact main and governed command", () => {
    const w=readFileSync(".github/workflows/channel-worker-install.yml","utf8");
    const c=readFileSync(".github/workflows/vps-deploy-command.yml","utf8");
    expect(w).toContain("Verify exact main SHA"); expect(w).toContain("build:channel-inbound-worker");
    expect(w).toContain("SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}");
    expect(c).toContain("/deploy-channel-worker"); expect(c).toContain("channel-worker-install.yml");
  });
});
