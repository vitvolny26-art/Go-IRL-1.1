import assert from 'node:assert/strict';
import { Buffer } from "node:buffer";
import { createHash, createHmac } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';

const jwtKey = 'local-fixture-signing-key-not-for-production';
const claims = {
  aud: 'authenticated',
  exp: Math.floor(Date.now() / 1000) + 60,
  iss: 'go-irl-supabase-edge',
  role: 'authenticated',
  sub: 'synthetic-current-profile',
  go_irl_user_key: 'synthetic-current-user',
};
const jwt = (customClaims = {}) => {
  const part = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const message = part({ alg: 'HS256', typ: 'JWT' }) + '.' + part({ ...claims, ...customClaims });
  return message + '.' + createHmac('sha256', jwtKey).update(message).digest('base64url');
};
const mockedSdk = 'https://esm.sh/@supabase/supabase-js@2.108.2';
const hooks = registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === mockedSdk) {
      return { shortCircuit: true, url: 'data:text/javascript,export const createClient = (...args) => globalThis.fixtureClient(...args)' };
    }
    return next(specifier, ctx);
  },
});
const pilotEnv = {};
const chatgptSubject = 'synthetic-chatgpt-subject';
let handler;
globalThis.Deno = {
  env: { get: (name) => ({
    SUPABASE_URL: 'https://test.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-no-service-access',
    GO_IRL_JWT_SECRET: jwtKey,
    ...pilotEnv,
  })[name] },
  serve: (fn) => { handler = fn; },
};
await import('../../supabase/functions/accountRequest/index.ts');
after(() => {
  hooks.deregister();
  delete globalThis.Deno;
  delete globalThis.fixtureClient;
});

const request = (body, authorization = jwt()) => handler(new globalThis.Request('https://test.invalid/accountRequest', {
  method: 'POST',
  headers: { authorization: `Bearer ${authorization}`, 'content-type': 'application/json' },
  body: JSON.stringify({ kind: 'account_deletion', correlationId: 'fixture-correlation', ...body }),
}));

function configure({ receipt = null, accountId = claims.sub, provider = "google", subject = "synthetic-google", linked = [] } = {}) {
  const calls = [];
  globalThis.fixtureClient = (url) => {
    assert.equal(url, 'https://test.invalid');
    calls.push('client');
    return {
      from(table) {
        calls.push(table);
        const chain = {
          select: () => chain,
          eq: () => table === 'account_deletion_receipts' ? chain
            : table === 'user_provider_identities' ? { data: linked, error: null } : chain,
          maybeSingle: async () => ({ error: null, data: table === 'account_deletion_receipts'
            ? receipt : { id: accountId, status: 'active', auth_provider: provider, provider_user_id: subject } }),
          insert: (row) => {
            calls.push(['insert', row.kind]);
            return chain;
          },
          single: async () => ({ error: null, data: { id: 'synthetic-request' } }),
          update: () => chain,
        };
        return chain;
      },
      rpc(name, args) {
        calls.push([name, args]);
        if (name === 'go_irl_resolve_auth_cleanup' || name === 'go_irl_finalize_account_deletion') return { data: [], error: null };
        if (name === 'go_irl_self_delete_account' || name === 'go_irl_sites_chatgpt_owner_self_delete') return {
          single: async () => ({ error: null, data: { status: 'scrubbed', receipt_id: args.p_receipt_id } }),
        };
        throw new Error('Unexpected mocked RPC');
      },
      storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    };
  };
  return calls;
}

test('rejects stale profile before opening the database client', async () => {
  const calls = configure({ receipt: { id: 'old-receipt', status: 'completed' } });
  const result = await request({ expectedProfileId: 'synthetic-former-profile' });
  assert.equal(result.status, 409);
  assert.deepEqual(await result.json(), { error: 'account_deletion_profile_changed' });
  assert.deepEqual(calls, []);
});

test('rejects malformed present profile IDs without database access', async () => {
  const calls = configure();
  for (const expectedProfileId of [null, 42, [], {}, '', claims.sub + ' ']) {
    assert.equal((await request({ expectedProfileId })).status, 409);
  }
  assert.deepEqual(calls, []);
});

test('first verifies the session, even with a matching expected profile', async () => {
  const calls = configure();
  assert.equal((await request({ expectedProfileId: claims.sub }, jwt({ exp: 1 }))).status, 401);
  assert.deepEqual(calls, []);
});

test('retains the original account ownership check and does not write on mismatch', async () => {
  const calls = configure({ accountId: 'different-account' });
  assert.equal((await request({ expectedProfileId: claims.sub })).status, 403);
  assert.deepEqual(calls, ['client', 'account_deletion_receipts', 'app_users']);
});

test('returns the original receipt on retry for both current and legacy clients', async () => {
  for (const body of [{ expectedProfileId: claims.sub }, {}]) {
    const calls = configure({ receipt: { id: 'synthetic-receipt', status: 'completed' } });
    const result = await request(body);
    assert.equal(result.status, 200);
    assert.equal((await result.json()).duplicate, true);
    assert.deepEqual(calls, ['client', 'account_deletion_receipts']);
  }
});

test('data export does not inherit a deletion-only restriction', async () => {
  const calls = configure();
  assert.equal((await request({ kind: 'data_export', expectedProfileId: 'not-this-profile' })).status, 202);
  assert.deepEqual(calls, ['client', 'app_users', 'account_requests', ['insert', 'data_export']]);
});

test('the verified flow passes a JSON array to the cleanup RPC and uses the session user key', async () => {
  const calls = configure();
  const result = await request({ expectedProfileId: claims.sub });
  assert.equal(result.status, 202);
  assert.equal((await result.json()).accountDeleted, true);
  const resolve = calls.find((x) => x[0] === 'go_irl_resolve_auth_cleanup');
  assert.deepEqual(JSON.parse(JSON.stringify(resolve[1])).p_subjects, [{ provider: 'google', subject: 'synthetic-google' }]);
  const scrub = calls.find((x) => x[0] === 'go_irl_self_delete_account');
  assert.equal(scrub[1].p_user_key, claims.go_irl_user_key);
});

const config = {
  GO_IRL_SITES_CHATGPT_SELF_DELETE_ENABLED: '1',
  GO_IRL_SITES_CHATGPT_SELF_DELETE_SOURCE_ID: claims.sub,
  GO_IRL_SITES_CHATGPT_SELF_DELETE_SUBJECT_SHA256: createHash('sha256').update(chatgptSubject).digest('hex'),
};
const sitesOpts = { provider: 'chatgpt', subject: chatgptSubject };
const sitesJwt = () => jwt({ go_irl_auth_provider: 'chatgpt' });
const scrubCalls = (calls) => calls.filter((x) => Array.isArray(x) && x[0].includes('self_delete'));
function setPilot(overrides) {
  for (const key of Object.keys(pilotEnv)) delete pilotEnv[key];
  Object.assign(pilotEnv, config, overrides);
}

for (const [name, overrides, profileId, opts] of [
  ['disabled by default', { GO_IRL_SITES_CHATGPT_SELF_DELETE_ENABLED: undefined }, claims.sub, {}],
  ['missing profile configuration', { GO_IRL_SITES_CHATGPT_SELF_DELETE_SOURCE_ID: undefined }, claims.sub, {}],
  ['not the configured profile', { GO_IRL_SITES_CHATGPT_SELF_DELETE_SOURCE_ID: 'fixture-other' }, claims.sub, {}],
  ['missing explicit expected profile', {}, undefined, {}],
  ['subject does not match configured hash', {}, claims.sub, { subject: 'fixture-other' }],
  ['will not delete a profile linked to another provider', {}, claims.sub, { linked: [{ provider: 'google', provider_user_id: 'fixture-google' }] }],
]) {
  test('Sites protection: ' + name, async () => {
    setPilot(overrides);
    const calls = configure({ ...sitesOpts, ...opts });
    const result = await request({ expectedProfileId: profileId }, sitesJwt());
    assert.equal(result.status, 409);
    assert.equal(scrubCalls(calls).length, 0);
    assert.equal(calls.includes('account_requests'), false);
  });
}

test('Sites positive fixture calls only the owner-scoped RPC', async () => {
  setPilot();
  const calls = configure(sitesOpts);
  const result = await request({ expectedProfileId: claims.sub }, sitesJwt());
  assert.equal(result.status, 202);
  assert.equal((await result.json()).accountDeleted, true);
  const [scrub] = scrubCalls(calls);
  assert.equal(scrubCalls(calls).length, 1);
  assert.equal(scrub[0], 'go_irl_sites_chatgpt_owner_self_delete');
  assert.equal(scrub[1].p_source_id, claims.sub);
  assert.equal(scrub[1].p_user_key, claims.go_irl_user_key);
  assert.equal(scrub[1].p_owner_subject_hash, config.GO_IRL_SITES_CHATGPT_SELF_DELETE_SUBJECT_SHA256);
  assert.equal(calls.includes('account_requests'), false);
});
