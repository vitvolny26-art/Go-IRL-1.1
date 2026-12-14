"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { verifySitesDev } = require("./sites-adapter.cjs");

const now = Date.parse("2026-12-14T08:20:00.000Z");
const iso = t => new Date(t).toISOString();
const manifest = {
  release_id: "sites-fixture-51", component: "chatgpt-site", environment: "development",
  git_sha: null, artifact_sha256: "a".repeat(64), build_id: "fixture-build-51",
  api_contract: "api-v1", mcp_contract: "mcp-v1", schema_min: 0, schema_max: 0,
  built_at: iso(now - 3000),
};
async function fixture(t, options = {}) {
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    assert.equal(req.method, "GET");
    assert.equal(req.url, "/version.json");
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers.cookie, undefined);
    res.writeHead(options.code ?? 200, {
      "content-type": options.type ?? "application/json",
      "cache-control": options.cache ?? "no-store",
      ...(options.location ? { location: options.location } : {}),
    });
    res.end(options.body ?? JSON.stringify({ ...manifest, ...options.mutate }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = "http://127.0.0.1:" + server.address().port;
  const target = { url, projectId: "appgprj_fixture", versionId: "appgprj_fixture~appgver_test",
    versionNumber: 51, deploymentId: "appgdep_fixture", manifest };
  const evidence = {
    observedAt: now - 1000,
    version: { project_id: target.projectId, id: target.versionId,
      version_number: target.versionNumber, deployment_id: target.deploymentId,
      source: { commit_sha: "b".repeat(40) } },
    deployment: { project_id: target.projectId, id: target.deploymentId,
      version_id: target.versionId, type: "publish", status: "succeeded",
      updated_at: iso(now - 2000), url: url + "/" },
  };
  return { target, evidence, run: () => verifySitesDev(target, evidence, { now: () => now }), count: () => requests };
}

test("MATCH requires exact Sites receipt and independent HTTP readback; ignores source commit", async t => {
  const f = await fixture(t);
  assert.deepEqual(await f.run(), { scope: "DEV_LOOPBACK_ONLY", status: "MATCH",
    publication: "CONFIRMED", readback: "MATCH", reason: "LIVE_MANIFEST_MATCH" });
  assert.equal(f.count(), 1);
});

for (const [label, mutate] of Object.entries({
  "different project": f => { f.evidence.deployment.project_id = "other"; },
  "different deployment": f => { f.evidence.version.deployment_id = "other"; },
  "different version": f => { f.evidence.deployment.version_id = "other"; },
  "different display number": f => { f.evidence.version.version_number = 50; },
  "preview is not publish": f => { f.evidence.deployment.type = "preview"; },
  "failed publication": f => { f.evidence.deployment.status = "failed"; },
  "pending publication": f => { f.evidence.deployment.status = "publishing"; },
  "different URL": f => { f.evidence.deployment.url = "http://127.0.0.1:42"; },
  "future capture": f => { f.evidence.observedAt = now + 1; },
  "missing publication timestamp": f => { delete f.evidence.deployment.updated_at; },
  "publication older than artifact": f => { f.evidence.deployment.updated_at = iso(now - 4000); },
  "non-loopback origin": f => { f.target.url = "https://example.com"; },
  "production manifest": f => { f.target.manifest = { ...manifest, environment: "production" }; },
  "Vercel SHA cannot fill Sites git_sha": f => { f.target.manifest = { ...manifest, git_sha: "b".repeat(40) }; },
})) test(label + " is UNKNOWN with no HTTP request", async t => {
  const f = await fixture(t);
  mutate(f);
  assert.equal((await f.run()).status, "UNKNOWN");
  assert.equal(f.count(), 0);
});

test("old observation is STALE without an HTTP request", async t => {
  const f = await fixture(t);
  f.target.manifest = { ...manifest, built_at: iso(now - 1000002) };
  f.evidence.observedAt = now - 1000000;
  f.evidence.deployment.updated_at = iso(now - 1000001);
  assert.equal((await f.run()).status, "STALE");
  assert.equal(f.count(), 0);
});

for (const [label, config, status] of [
  ["different live release", { mutate: { release_id: "older" } }, "DRIFT"],
  ["different live artifact", { mutate: { artifact_sha256: "f".repeat(64) } }, "DRIFT"],
  ["different API contract", { mutate: { api_contract: "api-v2" } }, "DRIFT"],
  ["different schema maximum", { mutate: { schema_max: 9 } }, "DRIFT"],
  ["not found", { code: 404 }, "UNKNOWN"],
  ["redirect", { code: 302, location: "/target" }, "UNKNOWN"],
  ["cached result", { cache: "max-age=90" }, "UNKNOWN"],
  ["HTML sign-in screen", { type: "text/html", body: "<html>Sign in</html>" }, "UNKNOWN"],
  ["invalid JSON", { body: "{" }, "UNKNOWN"],
  ["oversize body", { body: "x".repeat(4097) }, "UNKNOWN"],
]) test("confirmed publication and " + label + " => " + status, async t => {
  const f = await fixture(t, config);
  const result = await f.run();
  assert.equal(result.publication, "CONFIRMED");
  assert.equal(result.status, status);
  assert.equal(f.count(), 1);
});
