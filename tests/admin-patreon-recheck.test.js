const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../admin.html'), 'utf8');

const id = '11111111-1111-4111-8111-111111111111';
function fixture(invoke, confirm = () => true) {
  const target = html.match(/recheckPatreon: async[\s\S]*?(?=\n            revokeEntitlement:)/)?.[0];
  assert.ok(target, 'Admin has a Recheck Patreon action');
  const notices = [];
  const context = {
    State: { patreonRechecksPending: new Set() },
    window: { confirm },
    supabaseClient: { functions: { invoke } },
    UI: { showToast: (...args) => notices.push(args) },
  };
  const form = vm.runInNewContext(`({${target}})`, context);
  return { notices, run: async () => {
    const button = { dataset: { connectionId: id }, disabled: false, textContent: 'Recheck Patreon' };
    await form.recheckPatreon(button);
    assert.equal(button.disabled, false);
  }};
}

test('canceling admin confirmation never invokes the Edge Function', async () => {
  const { run } = fixture(() => assert.fail('unexpected invocation'), () => false);
  await run();
});

test('admin retry sends one explicit connection ID and ignores raw server messages', async () => {
  let calls = 0;
  const { run, notices } = fixture(async (name, request) => {
    calls++;
    assert.equal(name, 'sync-provider-entitlements');
    assert.equal(JSON.stringify(request.body), JSON.stringify({ provider: 'admin_patreon_recheck', admin_recheck_connection_id: id }));
    return { error: { context: new Response(JSON.stringify({ status: 'failed', stage: 'token_refresh', error: '<private>' })) } };
  });
  await run();
  assert.equal(calls, 1);
  assert.match(notices.flat().join(' '), /token refresh/i);
  assert.doesNotMatch(notices.flat().join(' '), /<private>/);
});

test('an exact reader lookup filters the provider list on the server before limiting results', async () => {
  const target = html.match(/getProviderConnections: async[\s\S]*?(?=\n            getAccessRedemptions:)/)[0];
  const calls = [];
  const query = {
    select() { return query; },
    eq(...args) { calls.push(args); return query; },
    order() { return query; },
    limit() { calls.push('limit'); return { data: [] }; },
  };
  const supabaseClient = { from: () => query };
  const db = vm.runInNewContext(`({${target}})`, { supabaseClient });
  await db.getProviderConnections(id);
  assert.deepEqual(calls, [['user_id', id], 'limit']);
});

test('creator lookup never sends the mutating recheck field and reports the Patreon tier as read-only', async () => {
  const target = html.match(/lookupPatreonTier: async[\s\S]*?(?=\n            recheckPatreon:)/)?.[0];
  assert.ok(target, 'Admin has a creator lookup action');
  const output = { textContent: '' };
  const state = { patreonRechecksPending: new Set() };
  const button = { dataset: { connectionId: id }, disabled: false, parentElement: { querySelector: () => output } };
  let calls = 0;
  const form = vm.runInNewContext(`({${target}})`, {
    State: state,
    UI: { showToast() {} },
    supabaseClient: { functions: { invoke: async (name, request) => {
      calls++;
      assert.equal(name, 'sync-provider-entitlements');
      assert.equal(JSON.stringify(request.body), JSON.stringify({ provider: 'admin_patreon_creator_lookup', admin_creator_lookup_connection_id: id }));
      return { data: { status: 'member_found', patron_status: 'active_patron', tiers: [{ id: '30', title: 'Resident Nemesis' }] } };
    }}},
  });
  await form.lookupPatreonTier(button);
  assert.equal(calls, 1);
  assert.match(output.textContent, /Resident Nemesis/);
  assert.match(output.textContent, /No access changed/);
  assert.equal(button.disabled, false);
  assert.equal(state.patreonRechecksPending.size, 0);
});
