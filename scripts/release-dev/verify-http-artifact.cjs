"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createServer } = require("node:http");
const { readdir, readFile, lstat } = require("node:fs/promises");
const { join } = require("node:path");
const { validateManifest, probeLoopback } = require("./release-manifest.cjs");

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function inventory(root) {
  const paths = [];
  async function visit(dir, prefix) {
    for (const name of (await readdir(dir)).sort()) {
      const rel = prefix + name;
      const path = join(dir, name);
      const st = await lstat(path);
      if (st.isDirectory()) await visit(path, rel + "/");
      else if (!st.isFile()) throw new Error("Non-regular artifact entry");
      else if (rel !== "version.json") paths.push(rel);
    }
  }
  await visit(root, "");
  return paths;
}
const encodePath = (rel) => "/" + rel.split("/").map(encodeURIComponent).join("/");
async function main() {
  const [root, expectedSha, expectedJson] = process.argv.slice(2);
  if (process.env.GOIRL_RELEASE_DEV !== "true" || process.env.VERCEL_ENV === "production") throw new Error("DEV only");
  const expected = JSON.parse(expectedJson);
  assert.ok(validateManifest(expected));
  assert.equal(expected.git_sha, expectedSha);
  assert.equal(expected.build_id, "sha256-" + expected.artifact_sha256);
  const files = await inventory(root);
  assert.ok(files.includes("index.html"));
  assert.ok(files.some(p => p.startsWith("assets/") && p.endsWith(".js")));
  const allow = new Map([...files, "version.json"].map(p => [encodePath(p), p]));
  const manifestBytes = await readFile(join(root,"version.json"));
  let mode = "normal";
  const server = createServer(async (req,res) => {
    try {
      const rel = allow.get(req.url);
      if (req.method !== "GET" || !rel || (mode === "missing" && rel === "index.html")) { res.writeHead(404, {"cache-control":"no-store"}); res.end(); return; }
      if (mode === "redirect" && rel === "version.json") { res.writeHead(302,{location:"/index.html"});res.end();return; }
      const bytes = rel === "version.json" ? manifestBytes : await readFile(join(root,rel));
      let body = bytes;
      if (mode === "tampered-manifest" && rel === "version.json") body = Buffer.from(JSON.stringify({...expected,git_sha:expectedSha === "a".repeat(40) ? "b".repeat(40) : "a".repeat(40)}));
      if (mode === "tampered-bytes" && rel === "index.html") body = Buffer.concat([bytes,Buffer.from("tampered")]);
      res.writeHead(200,{"content-type":rel === "version.json" ? "application/json" : "application/octet-stream","cache-control":mode === "cached" && rel === "version.json" ? "max-age=600" : "no-store","content-length":body.length});
      res.end(body);
    } catch { res.writeHead(500);res.end(); }
  });
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const origin = "http://127.0.0.1:" + server.address().port;
  async function get(rel) {
    const response = await fetch(origin+encodePath(rel),{redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"no-store");
    return Buffer.from(await response.arrayBuffer());
  }
  async function digest() {
    const h=createHash("sha256");
    for(const rel of files) {
      const bytes=await get(rel);
      h.update(JSON.stringify([rel,bytes.length,hash(bytes)])+"\n");
    }
    return h.digest("hex");
  }
  try {
    assert.equal((await probeLoopback(origin,expected)).status,"MATCH");
    assert.deepEqual(JSON.parse((await get("version.json")).toString("utf8")),expected);
    assert.equal(await digest(),expected.artifact_sha256);
    console.log("HTTP_ARTIFACT_READBACK PASS files="+files.length+" sha256="+expected.artifact_sha256);
    // Negative tests use the same served artifact, without mutating files.
    mode="tampered-manifest";assert.equal((await probeLoopback(origin,expected)).status,"DRIFT");console.log("NEGATIVE manifest drift PASS");
    mode="cached";assert.equal((await probeLoopback(origin,expected)).status,"UNKNOWN");console.log("NEGATIVE cache header PASS");
    mode="redirect";assert.equal((await probeLoopback(origin,expected)).status,"UNKNOWN");console.log("NEGATIVE redirect PASS");
    mode="missing";await assert.rejects(get("index.html"));console.log("NEGATIVE missing asset PASS");
    mode="tampered-bytes";assert.notEqual(await digest(),expected.artifact_sha256);console.log("NEGATIVE artifact tamper PASS");
    mode="normal";assert.equal((await probeLoopback(origin,expected)).status,"MATCH");
    console.log("HTTP_RUNTIME_READBACK PASS 5/5 negative scenarios");
  } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
