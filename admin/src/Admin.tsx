import { useCallback, useEffect, useState } from 'react';
import { CONNECTIONS, type ConnectionGroup, type ConnectionSpec, type ConnectionStatus } from '@shared/connections';
import { ENGINES, NOT_ENGINES, type EngineStatus } from '@shared/engines';
import { AdminError, adminKey, listConnections, listEngines, removeConnection, saveConnection, setAdminKey, testConnection } from './api';
import { I } from './icons';

const GROUPS: ConnectionGroup[] = ['AI editor', 'Captions', 'Footage', 'Generation', 'Sound', 'Web'];
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Card({ spec, status, readOnly, onChange }: { spec: ConnectionSpec; status?: ConnectionStatus; readOnly: boolean; onChange: (s: ConnectionStatus) => void }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'' | 'save' | 'test' | 'remove'>('');
  const [error, setError] = useState('');
  const connected = !!status?.connected;
  const fromServer = status?.source === 'server';

  const run = async (kind: 'save' | 'test' | 'remove') => {
    setError(''); setBusy(kind);
    try {
      if (kind === 'save') {
        onChange(await saveConnection(spec.id, values));
        setValues({});
        // A key that was just saved is tested straight away, so a typo shows now and not mid-edit.
        if (spec.test) onChange(await testConnection(spec.id));
      } else if (kind === 'test') onChange(await testConnection(spec.id));
      else { onChange(await removeConnection(spec.id)); setValues({}); setOpen(false); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong.'); }
    setBusy('');
  };

  return (
    <article className={`conn ${connected ? 'on' : ''}`}>
      <header className="conn-head">
        <span className="conn-dot" data-s={!connected ? 'off' : status?.tested && !status.tested.ok ? 'bad' : 'on'} aria-hidden />
        <div>
          <strong>{spec.name}</strong>
          <small>{!connected ? 'Not connected' : fromServer ? 'Connected in the server’s settings' : 'Connected'}{spec.used === 'soon' ? ' · not used by the editor yet' : ''}</small>
        </div>
        {!readOnly && <button className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Close' : connected ? 'Manage' : 'Connect'}</button>}
      </header>
      <p className="conn-purpose">{spec.purpose}</p>
      {status?.tested && connected && (
        <p className={`conn-test ${status.tested.ok ? 'ok' : 'bad'}`} role="status">
          {status.tested.ok ? <I.Check size={14} /> : <I.X size={14} />}<span>{status.tested.message} <em>Tested {when(status.tested.at)}.</em></span>
        </p>
      )}
      {open && (
        <form className="conn-form" onSubmit={(e) => { e.preventDefault(); run('save'); }}>
          {spec.fields.map((f) => {
            const cur = status?.fields[f.env];
            return (
              <label className="field" key={f.env}>
                <span>{f.label}{f.optional ? <em className="field-note"> · optional</em> : null}</span>
                <input
                  className="input"
                  type={f.secret ? 'password' : 'text'}
                  autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true"
                  value={values[f.env] ?? (f.secret ? '' : cur?.value ?? '')}
                  onChange={(e) => setValues({ ...values, [f.env]: e.target.value })}
                  placeholder={f.secret ? (cur?.set ? `Saved (${cur.hint}). Paste a new key to replace it` : f.placeholder ?? 'Paste the key') : f.placeholder ?? f.fallback ?? ''}
                />
              </label>
            );
          })}
          <small className="hint" style={{ margin: 0 }}>Get the key from: {spec.keyFrom}.{spec.test ? ` Test: ${spec.test.charAt(0).toLowerCase()}${spec.test.slice(1)}.` : ''}</small>
          {fromServer && <small className="hint" style={{ margin: 0 }}>This one is set in the server’s own settings. A key saved here takes over; disconnecting goes back to the server’s.</small>}
          {error && <p className="form-err" role="alert">{error}</p>}
          <div className="conn-actions">
            <button className="btn btn-primary" type="submit" disabled={!!busy || !Object.values(values).some((v) => v.trim())}>{busy === 'save' ? 'Saving' : 'Save'}</button>
            {connected && <button className="btn" type="button" disabled={!!busy} onClick={() => run('test')}>{busy === 'test' ? 'Testing' : 'Test'}</button>}
            {status?.source === 'saved' && <button className="btn btn-ghost" type="button" disabled={!!busy} onClick={() => run('remove')}><I.Trash size={14} /> Disconnect</button>}
          </div>
        </form>
      )}
    </article>
  );
}

const STATE_TEXT = { core: 'Core', wired: 'In use', ready: 'Installed' } as const;

/** The open-source tools on this server: which are installed, what each does, and its licence. */
function Engines() {
  const [list, setList] = useState<EngineStatus[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { listEngines().then(setList).catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t check the engines.')); }, []);
  const ok = list?.filter((e) => e.ok).length ?? 0;
  return (
    <>
      {error && <p className="form-err" role="alert">{error}</p>}
      {list && <p className="conn-count"><b className="tnum">{ok}</b> of {ENGINES.length} working on this server</p>}
      <section className="conn-group" aria-label="Engines">
        <h2>Built into Cutroom</h2>
        <div className="conn-grid">
          {ENGINES.map((e) => {
            const st = list?.find((x) => x.id === e.id);
            return (
              <article key={e.id} className={`conn ${st?.ok ? 'on' : ''}`}>
                <header className="conn-head">
                  <span className="conn-dot" data-s={!st ? 'off' : st.ok ? 'on' : 'bad'} aria-hidden />
                  <div>
                    <strong>{e.name}</strong>
                    <small>{!st ? 'Checking' : st.ok ? `Working${st.version ? ` · ${st.version}` : ''}` : 'Not working'} · {STATE_TEXT[e.state]}</small>
                  </div>
                </header>
                <p className="conn-purpose">{e.role}</p>
                {st?.note && <p className={`conn-test ${st.ok ? 'ok' : 'bad'}`}><span>{st.note}</span></p>}
                <small className="hint" style={{ margin: 0 }}>{e.repo} · {e.licence}</small>
              </article>
            );
          })}
        </div>
      </section>
      <section className="conn-group" aria-label="Not engines">
        <h2>From your editing setup, not built in yet</h2>
        <div className="conn-grid">
          {NOT_ENGINES.map((e) => (
            <article key={e.name} className="conn">
              <header className="conn-head"><span className="conn-dot" data-s="off" aria-hidden /><div><strong>{e.name}</strong><small>{e.repo} · {e.licence}</small></div></header>
              <p className="conn-purpose">{e.why}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

/** Admin page: connect the outside services the editor uses. Keys go to the server and never come back. */
export function Admin() {
  const [list, setList] = useState<ConnectionStatus[] | null>(null);
  const [gate, setGate] = useState<'loading' | 'ask' | 'setup' | 'open' | 'down'>('loading');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'connections' | 'engines'>('connections');

  const load = useCallback(async () => {
    if (!adminKey()) {
      // Ask the server whether Connections is set up at all before asking for a key.
      try { await listConnections(); } catch (err) { return setGate(err instanceof AdminError ? (err.setup ? 'setup' : 'ask') : 'down'); }
    }
    try { setList(await listConnections()); setGate('open'); setError(''); } catch (err) {
      if (err instanceof AdminError && err.setup) return setGate('setup');
      if (err instanceof AdminError && (err.status === 401 || err.status === 429)) { setAdminKey(''); setError(err.message); return setGate('ask'); }
      if (!(err instanceof AdminError)) return setGate('down');
      setError(err.message); setGate('ask');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = (s: ConnectionStatus) => setList((l) => (l ?? []).map((x) => (x.id === s.id ? s : x)));
  const count = list?.filter((c) => c.connected).length ?? 0;

  return (
    <>
    <header className="admin-bar">
      <span className="brand"><span className="brand-mark" aria-hidden><i /><i /></span>Cutroom</span>
      <span className="admin-tag">Admin</span>
      {gate === 'open' && <button className="btn btn-ghost" onClick={() => { setAdminKey(''); setList(null); setGate('ask'); }}><I.Lock size={14} /> Lock</button>}
    </header>
    <main className="page-inner">
      {gate === 'open' && (
        <div className="seg admin-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'connections'} aria-pressed={tab === 'connections'} onClick={() => setTab('connections')}>Connections</button>
          <button role="tab" aria-selected={tab === 'engines'} aria-pressed={tab === 'engines'} onClick={() => setTab('engines')}>Engines</button>
        </div>
      )}
      <header className="page-head">
        <h1>{tab === 'engines' && gate === 'open' ? 'Engines' : 'Connections'}</h1>
        {tab === 'engines' && gate === 'open'
          ? <p>The open-source tools that run on your server and do the editing work. Nothing here needs a key: they are installed with Cutroom.</p>
          : <p>Connect the services the editor works with. Keys are sent once to your server, stored encrypted there, and never shown again or sent back to any browser. Creators using the editor never see this site.</p>}
      </header>

      {gate === 'loading' && <p className="note">Checking the server…</p>}

      {gate === 'setup' && (
        <div className="conn-gate">
          <I.Lock size={22} />
          <strong>Turn Connections on first</strong>
          <ol>
            <li>Open the environment settings of the server that runs Cutroom’s backend.</li>
            <li>Add <code>CUTROOM_ADMIN_KEY</code> with a long random value only you know.</li>
            <li>Let the server restart, then come back and enter that value here.</li>
          </ol>
          <p>That key unlocks this page and encrypts every service key saved from it. Keep it: if it changes, the saved keys have to be entered again.</p>
          <button className="btn" onClick={load}>Check again</button>
        </div>
      )}

      {gate === 'ask' && (
        <form className="conn-gate" onSubmit={(e) => { e.preventDefault(); setAdminKey(code.trim()); setCode(''); setGate('loading'); load(); }}>
          <I.Lock size={22} />
          <strong>Admin only</strong>
          <p>Enter the admin key set on your server (<code>CUTROOM_ADMIN_KEY</code>). It stays in this tab and is forgotten when you close it.</p>
          <input className="input input-lg" type="password" autoFocus autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Admin key" aria-label="Admin key" />
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn btn-primary" type="submit" disabled={!code.trim()}>Unlock</button>
        </form>
      )}

      {gate === 'down' && (
        <div className="conn-gate">
          <I.X size={22} />
          <strong>The server isn’t answering</strong>
          <p>This site couldn’t reach the Cutroom server. Check that it is running, then try again.</p>
          <button className="btn" onClick={load}>Try again</button>
        </div>
      )}

      {gate === 'open' && tab === 'engines' && <Engines />}

      {gate === 'open' && tab === 'connections' && (
        <>
          {gate === 'open' && <p className="conn-count"><b className="tnum">{count}</b> of {CONNECTIONS.length} connected</p>}
          {GROUPS.map((g) => {
            const specs = CONNECTIONS.filter((c) => c.group === g);
            return (
              <section key={g} aria-label={g} className="conn-group">
                <h2>{g}</h2>
                <div className="conn-grid">
                  {specs.map((spec) => <Card key={spec.id} spec={spec} status={list?.find((c) => c.id === spec.id)} readOnly={false} onChange={update} />)}
                </div>
              </section>
            );
          })}
        </>
      )}
    </main>
    </>
  );
}
