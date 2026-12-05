import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CONNECTIONS, findConnection, hintOf, type ConnectionSpec, type ConnectionStatus } from '@shared/connections';

// Keys entered on the Connections page. They are stored encrypted on the server's disk,
// applied to the settings the rest of the backend already reads, and never sent back to
// the browser. Only someone with CUTROOM_ADMIN_KEY can read their status or change them.

type Saved = Record<string, { values: Record<string, string>; tested?: ConnectionStatus['tested'] }>;

export interface Vault { file: string; secret: string }

/** What the server's own environment held before anything saved was applied. */
const fromServer: Record<string, string | undefined> = {};
for (const spec of CONNECTIONS) for (const f of spec.fields) fromServer[f.env] = process.env[f.env]?.trim() || undefined;

export const adminSecret = () => process.env.CUTROOM_ADMIN_KEY?.trim() || '';
export const adminOk = (given: string | undefined) => {
  const want = adminSecret();
  if (!want || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
};

const keyFor = (secret: string, salt: Buffer) => scryptSync(secret, salt, 32);

export function seal(data: Saved, secret: string): string {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(secret, salt), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return JSON.stringify({ v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), body: body.toString('base64') });
}

export function unseal(text: string, secret: string): Saved {
  const box = JSON.parse(text) as { salt: string; iv: string; tag: string; body: string };
  const decipher = createDecipheriv('aes-256-gcm', keyFor(secret, Buffer.from(box.salt, 'base64')), Buffer.from(box.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.body, 'base64')), decipher.final()]).toString('utf8')) as Saved;
}

export async function load(vault: Vault): Promise<Saved> {
  let text: string;
  try { text = await readFile(vault.file, 'utf8'); } catch { return {}; }
  try { return unseal(text, vault.secret); } catch {
    // A changed admin key cannot open the old file. Say so rather than silently starting empty.
    throw new Error('Saved connections can’t be opened with the current CUTROOM_ADMIN_KEY. Restore the old key, or delete the connections file and connect again.');
  }
}

async function store(vault: Vault, data: Saved) {
  await mkdir(path.dirname(vault.file), { recursive: true });
  const tmp = `${vault.file}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, seal(data, vault.secret), { mode: 0o600 });
  await rename(tmp, vault.file);
}

/** Saved values win over the server's own; clearing a saved value falls back to the server's. */
export function applyToEnv(saved: Saved) {
  for (const spec of CONNECTIONS) {
    for (const f of spec.fields) {
      const v = saved[spec.id]?.values[f.env]?.trim() || fromServer[f.env];
      if (v) process.env[f.env] = v;
      else delete process.env[f.env];
    }
  }
}

const required = (spec: ConnectionSpec) => spec.fields.filter((f) => !f.optional);

export function statusOf(spec: ConnectionSpec, saved: Saved): ConnectionStatus {
  const mine = saved[spec.id]?.values ?? {};
  const fields: ConnectionStatus['fields'] = {};
  for (const f of spec.fields) {
    const v = mine[f.env]?.trim() || fromServer[f.env] || '';
    fields[f.env] = f.secret ? { set: !!v, hint: v ? hintOf(v) : undefined } : { set: !!v, value: v || undefined };
  }
  const connected = required(spec).every((f) => fields[f.env].set);
  const savedHere = required(spec).some((f) => !!mine[f.env]?.trim());
  return { id: spec.id, connected, source: !connected ? null : savedHere ? 'saved' : 'server', fields, tested: saved[spec.id]?.tested };
}

export const statuses = (saved: Saved) => CONNECTIONS.map((s) => statusOf(s, saved));

/** Clean one setting: no line breaks or control characters, a sane length, and a real https URL where one is asked for. */
function clean(env: string, raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (!v) return '';
  if (v.length > 400 || /[\u0000-\u001f\u007f]/.test(v)) throw new Error('That value has characters a key can’t contain. Paste it again.');
  if (env.endsWith('_URL')) {
    let u: URL;
    try { u = new URL(v); } catch { throw new Error('The base URL isn’t a valid address.'); }
    if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) throw new Error('The base URL must start with https://');
    return v.replace(/\/$/, '');
  }
  return v;
}

/** Save what was typed. An empty secret keeps the one already saved; an empty plain field clears it. */
export async function save(vault: Vault, id: string, incoming: Record<string, unknown>): Promise<ConnectionStatus> {
  const spec = findConnection(id);
  if (!spec) throw new Error('Unknown service.');
  const saved = await load(vault);
  const values = { ...(saved[id]?.values ?? {}) };
  for (const f of spec.fields) {
    if (!(f.env in incoming)) continue;
    const v = clean(f.env, incoming[f.env]);
    if (v) values[f.env] = v;
    else if (!f.secret) delete values[f.env];
  }
  saved[id] = { values }; // a changed key has not been tested yet
  const st = statusOf(spec, saved);
  if (!st.connected) throw new Error(`Enter the ${required(spec).filter((f) => !st.fields[f.env].set).map((f) => f.label.toLowerCase()).join(' and ')} to connect ${spec.name}.`);
  await store(vault, saved);
  applyToEnv(saved);
  return st;
}

export async function disconnect(vault: Vault, id: string): Promise<ConnectionStatus> {
  const spec = findConnection(id);
  if (!spec) throw new Error('Unknown service.');
  const saved = await load(vault);
  delete saved[id];
  await store(vault, saved);
  applyToEnv(saved);
  return statusOf(spec, saved);
}

// ---- Tests: one cheap, read-only call per service ----

type Probe = (env: (name: string) => string) => { url: string; init?: RequestInit };
const PROBES: Record<string, Probe> = {
  anthropic: (e) => ({ url: 'https://api.anthropic.com/v1/models?limit=1', init: { headers: { 'x-api-key': e('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' } } }),
  stt: (e) => ({ url: `${e('STT_BASE_URL') || 'https://api.openai.com/v1'}/models`, init: { headers: { authorization: `Bearer ${e('STT_API_KEY')}` } } }),
  pexels: (e) => ({ url: 'https://api.pexels.com/v1/search?query=city&per_page=1', init: { headers: { authorization: e('PEXELS_API_KEY') } } }),
  pixabay: (e) => ({ url: `https://pixabay.com/api/?key=${encodeURIComponent(e('PIXABAY_API_KEY'))}&q=city&per_page=3` }),
  elevenlabs: (e) => ({ url: 'https://api.elevenlabs.io/v1/models', init: { headers: { 'xi-api-key': e('ELEVENLABS_API_KEY') } } }),
  freesound: (e) => ({ url: 'https://freesound.org/apiv2/search/text/?query=whoosh&page_size=1', init: { headers: { authorization: `Token ${e('FREESOUND_API_KEY')}` } } }),
  tavily: (e) => ({ url: 'https://api.tavily.com/search', init: { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${e('TAVILY_API_KEY')}` }, body: JSON.stringify({ query: 'test', max_results: 1 }) } }),
};

/** Calls the service with the saved key and records what came back. Never includes the key in the message. */
export async function test(vault: Vault, id: string, fetcher: typeof fetch = fetch): Promise<ConnectionStatus> {
  const spec = findConnection(id);
  if (!spec) throw new Error('Unknown service.');
  const saved = await load(vault);
  const st = statusOf(spec, saved);
  if (!st.connected) throw new Error(`Connect ${spec.name} first.`);
  const probe = PROBES[id];
  let result: { ok: boolean; message: string };
  if (!probe) result = { ok: true, message: 'Saved. This service has no test call, so the key is checked the first time it is used.' };
  else {
    const env = (name: string) => saved[id]?.values[name]?.trim() || fromServer[name] || '';
    try {
      const { url, init } = probe(env);
      const res = await fetcher(url, { ...init, signal: AbortSignal.timeout(10000), redirect: 'error' });
      result = res.ok
        ? { ok: true, message: 'Working. The service accepted this key.' }
        : res.status === 401 || res.status === 403
          ? { ok: false, message: `The service rejected this key (${res.status}). Check it was copied in full and is still active.` }
          : res.status === 429
            ? { ok: false, message: 'The key was accepted but the account is out of quota or rate-limited (429).' }
            : { ok: false, message: `The service answered ${res.status}. The key may be fine; try again in a minute.` };
    } catch (err) {
      const timeout = err instanceof Error && err.name === 'TimeoutError';
      result = { ok: false, message: timeout ? 'The service didn’t answer within 10 seconds.' : 'The server couldn’t reach the service. Check the address and the server’s network.' };
    }
  }
  const next: Saved = { ...saved, [id]: { values: saved[id]?.values ?? {}, tested: { ...result, at: new Date().toISOString() } } };
  await store(vault, next);
  return statusOf(spec, next);
}
