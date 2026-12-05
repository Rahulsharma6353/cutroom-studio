import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CONNECTIONS } from '../shared/src/connections';
import { adminOk, disconnect, load, save, seal, statuses, test as probe, unseal, type Vault } from '../backend/src/lib/connections';

const KEY = 'sk-test-0123456789abcdefWXYZ';
const vaultIn = async (): Promise<Vault> => ({ file: path.join(await mkdtemp(path.join(os.tmpdir(), 'cutroom-conn-')), 'connections.enc'), secret: 'admin-secret-for-tests' });

test('saved keys are encrypted on disk and never returned', async () => {
  const vault = await vaultIn();
  const st = await save(vault, 'pexels', { PEXELS_API_KEY: KEY });
  assert.equal(st.connected, true);
  assert.equal(st.source, 'saved');
  assert.deepEqual(st.fields.PEXELS_API_KEY, { set: true, hint: '••••WXYZ' });
  assert.ok(!JSON.stringify(statuses(await load(vault))).includes(KEY), 'the key never appears in what the browser gets');
  assert.ok(!(await readFile(vault.file, 'utf8')).includes(KEY), 'the key is not readable in the file');
  assert.equal(process.env.PEXELS_API_KEY, KEY, 'the server can use it');

  const after = await disconnect(vault, 'pexels');
  assert.equal(after.connected, false);
  assert.equal(process.env.PEXELS_API_KEY, undefined);
});

test('the wrong admin key cannot open the file', async () => {
  const sealed = seal({ pexels: { values: { PEXELS_API_KEY: KEY } } }, 'right');
  assert.equal(unseal(sealed, 'right').pexels.values.PEXELS_API_KEY, KEY);
  assert.throws(() => unseal(sealed, 'wrong'));
});

test('admin access needs the exact key', () => {
  const before = process.env.CUTROOM_ADMIN_KEY;
  delete process.env.CUTROOM_ADMIN_KEY;
  assert.equal(adminOk('anything'), false, 'with no admin key set, nobody gets in');
  process.env.CUTROOM_ADMIN_KEY = 'open-sesame-long';
  assert.equal(adminOk('open-sesame-long'), true);
  assert.equal(adminOk('open-sesame-lonG'), false);
  assert.equal(adminOk(undefined), false);
  if (before === undefined) delete process.env.CUTROOM_ADMIN_KEY; else process.env.CUTROOM_ADMIN_KEY = before;
});

test('an empty key field keeps the saved key; plain fields can change beside it', async () => {
  const vault = await vaultIn();
  await save(vault, 'stt', { STT_API_KEY: KEY, STT_BASE_URL: 'https://api.groq.com/openai/v1/' });
  const st = await save(vault, 'stt', { STT_API_KEY: '', STT_MODEL: 'whisper-large-v3' });
  assert.equal(st.fields.STT_API_KEY.hint, '••••WXYZ');
  assert.equal(st.fields.STT_BASE_URL.value, 'https://api.groq.com/openai/v1');
  assert.equal(process.env.STT_MODEL, 'whisper-large-v3');
  await disconnect(vault, 'stt');
});

test('bad input is refused', async () => {
  const vault = await vaultIn();
  await assert.rejects(save(vault, 'pexels', {}), /api key/);
  await assert.rejects(save(vault, 'pexels', { PEXELS_API_KEY: 'abc\ndef' }));
  await assert.rejects(save(vault, 'stt', { STT_API_KEY: KEY, STT_BASE_URL: 'http://example.com' }), /https/);
  await assert.rejects(save(vault, 'nope', { X: 'y' }), /Unknown/);
  await assert.rejects(save(vault, 'pexels', { PEXELS_API_KEY: KEY, NODE_OPTIONS: '--inspect' }).then(() => { if (process.env.NODE_OPTIONS === '--inspect') throw new Error('set a setting outside the list'); throw new Error('ok'); }), /ok/);
  await disconnect(vault, 'pexels');
});

test('testing a connection reports what the service said, without the key', async () => {
  const vault = await vaultIn();
  await save(vault, 'pexels', { PEXELS_API_KEY: KEY });
  let sent = '';
  const ok = await probe(vault, 'pexels', (async (_url: string, init?: RequestInit) => { sent = String((init?.headers as Record<string, string>).authorization); return new Response('{}', { status: 200 }); }) as typeof fetch);
  assert.equal(sent, KEY, 'the saved key is what gets tested');
  assert.equal(ok.tested?.ok, true);
  const bad = await probe(vault, 'pexels', (async () => new Response('{}', { status: 401 })) as typeof fetch);
  assert.equal(bad.tested?.ok, false);
  assert.match(bad.tested!.message, /rejected/);
  assert.ok(!bad.tested!.message.includes(KEY));
  const down = await probe(vault, 'pexels', (async () => { throw new Error('ENOTFOUND'); }) as typeof fetch);
  assert.match(down.tested!.message, /couldn’t reach/);
  await disconnect(vault, 'pexels');
});

test('every listed service has a required secret and unique settings', () => {
  const seen = new Set<string>();
  for (const c of CONNECTIONS) {
    assert.ok(c.fields.some((f) => f.secret && !f.optional), c.id);
    for (const f of c.fields) { assert.ok(!seen.has(f.env), f.env); seen.add(f.env); assert.match(f.env, /^[A-Z][A-Z0-9_]+$/); }
  }
});
