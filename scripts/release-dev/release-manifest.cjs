"use strict";
const { createHash } = require("node:crypto");
const { readdir, readFile, lstat } = require("node:fs/promises");
const { join } = require("node:path");

const fields = ["release_id", "component", "environment", "git_sha", "artifact_sha256", "build_id", "api_contract", "mcp_contract", "schema_min", "schema_max", "built_at"];
const components = new Set(["website", "vps", "telegram", "chatgpt-site"]);
const identifier = (v) => typeof v === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(v);
const sha = (v, n) => typeof v === "string" && v.length === n && /^[0-9a-f]+$/.test(v);
const timestamp = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;

function validateManifest(v) {
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).length !== fields.length || !fields.every(k => Object.hasOwn(v, k))) return false;
  return identifier(v.release_id) && components.has(v.component) && v.environment === "development"
    && (v.component === "chatgpt-site" ? v.git_sha === null : sha(v.git_sha, 40))
    && sha(v.artifact_sha256, 64) && identifier(v.build_id)
    && identifier(v.api_contract) && identifier(v.mcp_contract)
    && Number.isSafeInteger(v.schema_min) && v.schema_min >= 0
    && Number.isSafeInteger(v.schema_max) && v.schema_max >= v.schema_min && timestamp(v.built_at);
}

async function hashArtifact(root) {
  const hash = createHash("sha256");
  async function walk(dir, prefix) {
    for (const name of (await readdir(dir)).sort()) {
      const rel = prefix + name;
      if (rel === "version.json") continue;
      const path = join(dir, name);
      const st = await lstat(path);
      if (st.isDirectory()) await walk(path, rel + "/");
      else if (st.isFile()) {
        const bytes = await readFile(path);
        hash.update(JSON.stringify([rel, bytes.length, createHash("sha256").update(bytes).digest("hex")]) + "\n");
      } else throw new Error("Non-regular artifact entry");
    }
  }
  if (!(await lstat(root)).isDirectory()) throw new Error("Artifact root must be a directory");
  await walk(root, "");
  return hash.digest("hex");
}

function classify(expected, observed, now, maxAgeMs = 900000) {
  if (!validateManifest(expected) || !Number.isSafeInteger(now) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) throw new Error("Invalid target or clock");
  if (!observed || !validateManifest(observed.manifest) || !Number.isSafeInteger(observed.observedAt) || observed.observedAt > now || Date.parse(observed.manifest.built_at) > observed.observedAt) return "UNKNOWN";
  if (now - observed.observedAt > maxAgeMs) return "STALE";
  return fields.every(k => expected[k] === observed.manifest[k]) ? "MATCH" : "DRIFT";
}

async function probeLoopback(origin, expected, options = {}) {
  // Actual HTTP is intentionally limited to isolated local fixtures in this phase.
  const url = new URL(origin);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("DEV loopback origin required");
  if (!validateManifest(expected)) throw new Error("Invalid target");
  const now = options.now ?? Date.now;
  const signal = AbortSignal.timeout(options.timeoutMs ?? 3000);
  let reader;
  try {
    const r = await fetch(new URL("/version.json", url), { method: "GET", redirect: "error", cache: "no-store", credentials: "omit", signal, headers: { accept: "application/json" } });
    if (!r.ok || !/^application\/json(?:\s*;|$)/i.test(r.headers.get("content-type") ?? "") || !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(r.headers.get("cache-control") ?? "") || !r.body) return { status: "UNKNOWN" };
    reader = r.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return { status: "UNKNOWN" }; }
      chunks.push(Buffer.from(value));
    }
    const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (!validateManifest(manifest)) return { status: "UNKNOWN" };
    const observed = { manifest, observedAt: now() };
    return { status: classify(expected, observed, now()), observed };
  } catch {
    return { status: "UNKNOWN" };
  } finally {
    if (reader) reader.releaseLock();
  }
}

module.exports = { validateManifest, hashArtifact, classify, probeLoopback };
