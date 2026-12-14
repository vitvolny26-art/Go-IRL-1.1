"use strict";

const { validateManifest, probeLoopback } = require("./release-manifest.cjs");

const opaque = value => typeof value === "string" && /^[A-Za-z0-9_~-]{1,200}$/.test(value);
const positiveInt = value => Number.isSafeInteger(value) && value > 0;
const clockTime = value => Number.isSafeInteger(value) && value >= 0;

function loopbackOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && url.hostname === "127.0.0.1" &&
      Boolean(url.port) && (value === url.origin || value === url.origin + "/") ? url.origin : null;
  } catch {
    return null;
  }
}

// A success receipt describes a completed publication, not what the URL serves now.
// The expected Sites identifiers come from the release plan / authorized receipt
// registration. They are never populated from the observation being verified.
async function verifySitesDev(target, evidence, options = {}) {
  const { manifest, projectId, versionId, deploymentId, versionNumber } = target ?? {};
  const origin = loopbackOrigin(target?.url);
  const now = options.now ?? Date.now;
  const maxAgeMs = options.maxAgeMs ?? 900000;
  const fail = (status, reason, publication = "UNVERIFIED") => ({
    scope: "DEV_LOOPBACK_ONLY", status, publication, readback: "NOT_RUN", reason,
  });
  const stamp = now();
  if (!origin || !validateManifest(manifest) || manifest.component !== "chatgpt-site" ||
      ![projectId, versionId, deploymentId].every(opaque) || !positiveInt(versionNumber) ||
      !clockTime(stamp) || !positiveInt(maxAgeMs)) {
    return fail("UNKNOWN", "INVALID_DEV_TARGET");
  }

  const { version, deployment, observedAt } = evidence ?? {};
  if (!clockTime(observedAt) || observedAt > stamp ||
      !version || !deployment ||
      version.project_id !== projectId || deployment.project_id !== projectId ||
      version.id !== versionId || deployment.version_id !== versionId ||
      version.version_number !== versionNumber ||
      version.deployment_id !== deploymentId || deployment.id !== deploymentId ||
      loopbackOrigin(deployment.url) !== origin ||
      deployment.type !== "publish" || deployment.status !== "succeeded") {
    return fail("UNKNOWN", "PUBLICATION_NOT_CONFIRMED");
  }

  const updatedAt = typeof deployment.updated_at === "string" ? Date.parse(deployment.updated_at) : NaN;
  if (!clockTime(updatedAt) || updatedAt > observedAt || updatedAt < Date.parse(manifest.built_at)) {
    return fail("UNKNOWN", "PUBLICATION_CLOCK_INVALID");
  }
  if (stamp - observedAt > maxAgeMs) return fail("STALE", "PUBLICATION_EVIDENCE_STALE");
  // No redirect, credentials, or network access beyond the exact DEV loopback.
  // Source commit in the version record is intentionally not an artifact identity.
  const result = await probeLoopback(origin, manifest, { now, timeoutMs: options.timeoutMs });
  const status = result.status;
  return {
    scope: "DEV_LOOPBACK_ONLY", status, publication: "CONFIRMED", readback: status,
    reason: status === "MATCH" ? "LIVE_MANIFEST_MATCH" :
      status === "DRIFT" ? "LIVE_MANIFEST_MISMATCH" : "LIVE_MANIFEST_UNVERIFIED",
  };
}

module.exports = { verifySitesDev };
