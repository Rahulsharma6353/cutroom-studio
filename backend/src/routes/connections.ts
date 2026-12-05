import path from 'node:path';
import { adminOk, adminSecret, applyToEnv, disconnect, load, save, statuses, test, type Vault } from '../lib/connections';
import { ROOT } from '../lib/storage';

const vault = (): Vault => ({ file: path.join(ROOT, 'connections.enc'), secret: adminSecret() });
const fail = (err: unknown, status = 400) => Response.json({ error: err instanceof Error ? err.message : 'Something went wrong.' }, { status });

// Wrong admin keys are slowed down: after 8 misses in a minute, everyone waits.
let misses: number[] = [];

/** Admin only. Returns a refusal Response, or null when the caller may go on. */
export function guard(request: Request): Response | null {
  if (!adminSecret()) return Response.json({ error: 'Connections are switched off on this server. Set CUTROOM_ADMIN_KEY in the server’s settings, restart it, then enter that key here.', setup: true }, { status: 403 });
  const now = Date.now();
  misses = misses.filter((t) => now - t < 60000);
  if (misses.length >= 8) return Response.json({ error: 'Too many wrong admin keys. Wait a minute and try again.' }, { status: 429 });
  if (!adminOk(request.headers.get('x-cutroom-admin') ?? undefined)) {
    misses.push(now);
    return Response.json({ error: 'That admin key didn’t work.' }, { status: 401 });
  }
  return null;
}

/** Apply saved connections when the server starts. */
export async function boot() {
  if (!adminSecret()) return;
  try { applyToEnv(await load(vault())); } catch (err) { console.error('[connections]', err instanceof Error ? err.message : err); }
}

export async function LIST(request: Request) {
  const no = guard(request);
  if (no) return no;
  try { return Response.json({ connections: statuses(await load(vault())) }, { headers: { 'cache-control': 'no-store' } }); } catch (err) { return fail(err, 500); }
}

export async function SAVE(request: Request, id: string) {
  const no = guard(request);
  if (no) return no;
  const body = (await request.json().catch(() => null)) as { values?: Record<string, unknown> } | null;
  if (!body?.values || typeof body.values !== 'object') return fail(new Error('Nothing to save.'));
  try { return Response.json({ connection: await save(vault(), id, body.values) }); } catch (err) { return fail(err); }
}

export async function REMOVE(request: Request, id: string) {
  const no = guard(request);
  if (no) return no;
  try { return Response.json({ connection: await disconnect(vault(), id) }); } catch (err) { return fail(err); }
}

export async function TEST(request: Request, id: string) {
  const no = guard(request);
  if (no) return no;
  try { return Response.json({ connection: await test(vault(), id) }); } catch (err) { return fail(err); }
}
