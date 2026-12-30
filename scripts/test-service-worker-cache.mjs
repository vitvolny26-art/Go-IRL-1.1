/* global Headers, Response */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";

const source = readFileSync(process.env.GO_IRL_SW_TEST_SOURCE || new URL("../public/service-worker.js", import.meta.url), "utf8");
const origin = "https://go-irl.fun";
const v7 = "go-irl-offline-v7";
const artwork = "/services/cards-3x4/s-01-manicure.webp";
const key = (request) => new URL(typeof request === "string" ? request : request.url, origin).href;
const request = (path, options = {}) => ({
  url: new URL(path, origin).href,
  method: "GET",
  mode: "cors",
  headers: new Headers(),
  cache: "default",
  ...options,
});
const image = (headers = {}) => new Response("public-artwork", {
  headers: { "content-type": "image/webp", ...headers },
});

function harness() {
  const handlers = new Map();
  const stores = new Map();
  const network = [];
  let reply = () => Promise.resolve(new Response("fresh"));
  let claimed = false;
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      addAll: async (urls) => { for (const url of urls) entries.set(key(url), new Response("offline")); },
      match: async (req) => entries.get(key(req))?.clone(),
      put: async (req, response) => { entries.set(key(req), response.clone()); },
      delete: async (req) => entries.delete(key(req)),
      keys: async () => [...entries.keys()].map((url) => ({ url })),
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (req, options = {}) => {
      const names = options.cacheName ? [options.cacheName] : [...stores.keys()];
      for (const name of names) {
        const response = stores.get(name)?.get(key(req));
        if (response) return response.clone();
      }
    },
  };
  runInNewContext(source, {
    URL, Response, caches,
    fetch: (req, options) => { network.push({ req, options }); return reply(req, options); },
    self: {
      location: { origin },
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: () => {},
      clients: { claim: () => { claimed = true; } },
    },
  });
  return {
    stores, network, open,
    get claimed() { return claimed; },
    setReply: (fn) => { reply = fn; },
    offline: () => { reply = () => Promise.reject(new Error("offline")); },
    lifecycle: async (name) => {
      let pending;
      handlers.get(name)({ waitUntil: (promise) => { pending = promise; } });
      await pending;
    },
    dispatch: (req) => {
      let response;
      handlers.get("fetch")({ request: req, respondWith: (promise) => { response = promise; } });
      return response;
    },
    contains: (req) => [...stores.values()].some((entries) => entries.has(key(req))),
  };
}
async function boot() {
  const h = harness();
  await h.lifecycle("install");
  await h.lifecycle("activate");
  return h;
}

test("activation purges old GO IRL caches, not unrelated caches", async () => {
  const h = harness();
  await (await h.open("go-irl-offline-v6")).put("/api/profile", new Response("private-fixture"));
  await h.open("other-app");
  await h.lifecycle("install");
  await h.lifecycle("activate");
  assert.deepEqual([...h.stores.keys()].sort(), [v7, "other-app"].sort());
  assert.equal(h.contains("/api/profile"), false);
  assert.equal(h.claimed, true);
  assert.deepEqual([...h.stores.get(v7).keys()], [key("/offline.html")]);
});

test("navigation is network first and falls back only to the current offline page", async () => {
  const h = await boot();
  await (await h.open("other-app")).put("/", new Response("private-stale-document"));
  const req = request("/", { mode: "navigate" });
  assert.equal(await (await h.dispatch(req)).text(), "fresh");
  assert.equal(h.network.at(-1).options.cache, "no-store");
  h.offline();
  assert.equal(await (await h.dispatch(req)).text(), "offline");
});

for (const path of ["/api/profile", "/auth/session", "/services/beauty/master", "/unrecognized-private-route"]) {
  test(`never stores or serves private GET ${path} after session change`, async () => {
    const h = await boot();
    h.setReply(() => Promise.resolve(new Response("fixture-user-a", { headers: { "cache-control": "private, no-store" } })));
    const req = request(path);
    assert.equal(await (await h.dispatch(req)).text(), "fixture-user-a");
    await Promise.resolve();
    assert.equal(h.contains(req), false);
    h.setReply(() => Promise.resolve(new Response("fixture-user-b")));
    assert.equal(await (await h.dispatch(req)).text(), "fixture-user-b");
    h.offline();
    await assert.rejects(h.dispatch(req), /offline/);
  });
}

test("public service artwork is anonymous, network-first and available offline", async () => {
  const h = await boot();
  h.setReply(() => Promise.resolve(image()));
  const req = request(artwork);
  assert.equal(await (await h.dispatch(req)).text(), "public-artwork");
  assert.equal(h.network.at(-1).options.credentials, "omit");
  assert.equal(h.contains(req), true);
  h.offline();
  assert.equal(await (await h.dispatch(req)).text(), "public-artwork");
});

for (const headers of [
  { "cache-control": "public, no-store" },
  { "cache-control": "private, max-age=0" },
  { "cache-control": 'no-cache="Set-Cookie"' },
  { vary: "Accept-Encoding, Cookie" },
  { vary: "Authorization" },
  { vary: "*" },
  { "content-type": "text/html" },
]) {
  test(`rejects and evicts non-cacheable artwork: ${JSON.stringify(headers)}`, async () => {
    const h = await boot();
    const req = request(artwork);
    h.setReply(() => Promise.resolve(image()));
    await h.dispatch(req);
    assert.equal(h.contains(req), true);
    h.setReply(() => Promise.resolve(image(headers)));
    await h.dispatch(req);
    assert.equal(h.contains(req), false);
    h.offline();
    assert.equal((await h.dispatch(req)).type, "error");
  });
}

test("query strings, Authorization and Range cannot enter public artwork cache", async () => {
  const h = await boot();
  h.setReply(() => Promise.resolve(image()));
  const requests = [
    request(artwork + "?token=synthetic"),
    request(artwork, { headers: new Headers({ Authorization: "Bearer synthetic" }) }),
    request(artwork, { headers: new Headers({ Range: "bytes=0-10" }) }),
    request(artwork, { cache: "no-store" }),
  ];
  for (const req of requests) {
    await h.dispatch(req);
    assert.equal(h.contains(req), false);
    assert.equal(h.network.at(-1).options.credentials, undefined);
  }
});

test("unhashed application assets are fetched fresh and never served from legacy cache", async () => {
  const h = await boot();
  const req = request("/assets/app.js");
  await (await h.open("other-app")).put(req, new Response("stale"));
  assert.equal(await (await h.dispatch(req)).text(), "fresh");
  h.offline();
  await assert.rejects(h.dispatch(req), /offline/);
});

const hashed = "/assets/index-go-irl-v0-AbCd1234.js";
const script = (body = "code") => new Response(body, { headers: { "content-type": "text/javascript" } });

test("hashed build files download once and then open without the network", async () => {
  const h = await boot();
  h.setReply(() => Promise.resolve(script()));
  assert.equal(await (await h.dispatch(request(hashed))).text(), "code");
  assert.equal(h.network.length, 1);
  h.offline();
  assert.equal(await (await h.dispatch(request(hashed))).text(), "code");
  assert.equal(h.network.length, 1);
});

test("an HTML fallback or an error is never stored as a build file", async () => {
  const h = await boot();
  for (const response of [
    new Response("<html>", { headers: { "content-type": "text/html; charset=utf-8" } }),
    new Response("missing", { status: 404, headers: { "content-type": "text/javascript" } }),
  ]) {
    h.setReply(() => Promise.resolve(response));
    await h.dispatch(request(hashed));
    assert.equal(h.contains(request(hashed)), false);
  }
});

test("build file storage stays bounded and drops the oldest files", async () => {
  const h = await boot();
  h.setReply(() => Promise.resolve(script()));
  const name = (n) => `/assets/chunk-go-irl-v0-${String(n).padStart(8, "0")}.js`;
  for (let n = 0; n < 203; n += 1) await h.dispatch(request(name(n)));
  assert.equal(h.stores.get("go-irl-assets-v1").size, 200);
  assert.equal(h.contains(request(name(2))), false);
  assert.equal(h.contains(request(name(202))), true);
});

test("non-GET and cross-origin operations remain untouched", async () => {
  const h = await boot();
  assert.equal(h.dispatch(request("/api/profile", { method: "POST" })), undefined);
  assert.equal(h.dispatch(request("https://other.example/asset.webp")), undefined);
  assert.equal(h.network.length, 0);
});
