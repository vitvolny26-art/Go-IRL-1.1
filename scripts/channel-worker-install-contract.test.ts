import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/channel-worker-install.yml", "utf8");
const bridge = readFileSync(".github/workflows/vps-deploy-command.yml", "utf8");
const helper = readFileSync("ops/workerctl/go-irl-channel-workerctl", "utf8");
const policy = readFileSync("ops/sudoers/go-irl-channel-worker", "utf8");

describe("channel worker privilege boundary", () => {
  it("uses the owner bridge and checks exact main without interpolating input as shell code", () => {
    expect(bridge).toContain("/deploy-channel-worker");
    expect(bridge).toContain("channel-worker-install.yml");
    expect(workflow).toContain("repos/$GITHUB_REPOSITORY/git/ref/heads/main");
    expect(workflow).toContain('test "$actual" = "$RELEASE_SHA"');
    expect(workflow).not.toMatch(/actions\/checkout|GITHUB_WORKSPACE|secrets\.|install-helper|install-config/);
  });

  it("grants one explicit operation and removes self-installation", () => {
    expect(policy.split("\n").filter((line) => line && !line.startsWith("#"))).toEqual([
      "goirl-runner ALL=(root) NOPASSWD: /usr/local/sbin/go-irl-channel-workerctl activate",
    ]);
    expect(existsSync("ops/bootstrap/bootstrap-channel-workerctl")).toBe(false);
    expect(helper).not.toMatch(/install_helper|install_runtime|install_config|eval |\bsource /);
    expect(helper).toContain("administrator_approval_missing");
    expect(helper).toContain("release_tree_not_protected");
  });

  it("attests only after a new process runs the trusted release and passes queue smoke", () => {
    expect(helper).toContain('readlink -f "/proc/$pid/cwd"');
    const restart = helper.lastIndexOf('systemctl restart "$unit"');
    const smoke = helper.lastIndexOf('transient "$release/$smoke"');
    const attest = helper.lastIndexOf('mv -Tf "$att" "$base/release-sha"');
    expect(restart).toBeGreaterThan(-1);
    expect(smoke).toBeGreaterThan(restart);
    expect(attest).toBeGreaterThan(smoke);
    expect(helper).toContain('replace_link "$previous"');
  });
});
