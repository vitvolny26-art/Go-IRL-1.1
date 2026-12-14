"use strict";
const { execFileSync } = require("node:child_process");
const { mkdtemp, writeFile, stat } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { hashArtifact, validateManifest } = require("./release-manifest.cjs");
const { stampSharedBuild } = require("./shared-build.cjs");

async function main() {
  const [expectedSha, releaseId, apiContract, mcpContract, schemaMin, schemaMax] = process.argv.slice(2);
  if (process.env.GOIRL_RELEASE_DEV !== "true" || process.env.VERCEL_ENV === "production") throw new Error("Explicit DEV-only build required");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  if (!/^[0-9a-f]{40}$/.test(expectedSha ?? "") || git("rev-parse", "HEAD") !== expectedSha || git("status", "--porcelain", "--untracked-files=all")) throw new Error("Clean exact checkout required");
  const out = await mkdtemp(join(tmpdir(), "goirl-release-dev-"));
  execFileSync("pnpm", ["exec", "vite", "build", "--outDir", out, "--emptyOutDir"], { stdio: "inherit" });
  if (!(await stat(join(out, "index.html"))).isFile() || git("rev-parse", "HEAD") !== expectedSha || git("status", "--porcelain", "--untracked-files=all")) throw new Error("Build checkout changed");
  await stampSharedBuild(out, releaseId, expectedSha);
  const digest = await hashArtifact(out);
  const manifest = { release_id: releaseId, component: "website", environment: "development", git_sha: expectedSha, artifact_sha256: digest, build_id: "sha256-" + digest, api_contract: apiContract, mcp_contract: mcpContract, schema_min: Number(schemaMin), schema_max: Number(schemaMax), built_at: new Date().toISOString() };
  if (!validateManifest(manifest)) throw new Error("Invalid release metadata");
  await writeFile(join(out, "version.json"), JSON.stringify(manifest) + "\n", { flag: "wx" });
  console.log("DEV_ARTIFACT_PATH=" + out);
  console.log("DEV_ARTIFACT_MANIFEST=" + JSON.stringify(manifest));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
