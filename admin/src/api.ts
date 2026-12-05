import type { ConnectionStatus } from '@shared/connections';
import type { EngineStatus } from '@shared/engines';

/** Same origin when the API server serves this site; set VITE_API_URL when it is hosted on its own domain. */
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/** The admin key lives only in this tab: closing it signs the admin out. */
const ADMIN = 'cutroom-admin';
export const adminKey = () => { try { return sessionStorage.getItem(ADMIN) ?? ''; } catch { return ''; } };
export const setAdminKey = (k: string) => { try { if (k) sessionStorage.setItem(ADMIN, k); else sessionStorage.removeItem(ADMIN); } catch { /* asked again next time */ } };

/** The server answered with a refusal. A plain Error means it could not be reached at all. */
export class AdminError extends Error {
  constructor(message: string, public status: number, public setup = false) { super(message); }
}
async function call<T>(url: string, method: 'GET' | 'PUT' | 'DELETE' | 'POST', body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/api/admin${url}`, {
    method, cache: 'no-store',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), 'x-cutroom-admin': adminKey() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!json) throw new Error('The server did not answer.');
  if (!res.ok) throw new AdminError(json.error ?? 'Something went wrong. Try again.', res.status, !!json.setup);
  return json as T;
}
const admin = <T>(path: string, method: 'GET' | 'PUT' | 'DELETE' | 'POST', body?: unknown) => call<T>(`/connections${path}`, method, body);
export const listConnections = () => admin<{ connections: ConnectionStatus[] }>('', 'GET').then((r) => r.connections);
export const saveConnection = (id: string, values: Record<string, string>) => admin<{ connection: ConnectionStatus }>(`/${id}`, 'PUT', { values }).then((r) => r.connection);
export const removeConnection = (id: string) => admin<{ connection: ConnectionStatus }>(`/${id}`, 'DELETE').then((r) => r.connection);
export const testConnection = (id: string) => admin<{ connection: ConnectionStatus }>(`/${id}/test`, 'POST').then((r) => r.connection);
export const listEngines = () => call<{ engines: EngineStatus[] }>('/engines', 'GET').then((r) => r.engines);
