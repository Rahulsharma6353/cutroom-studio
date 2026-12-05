'use client';
import { useMemo, useRef, useState } from 'react';
import type { Project, ProjectSummary, TrackKind } from '@shared/types';
import { SceneThumb, ratioOf } from '@shared/frame/Thumb';
import { forkStyle, type EditStyle } from '@shared/style';
import { uid } from '@shared/util';
import { toUploaded } from '../lib/files';
import { useStore } from '../store/useStore';
import { I } from './icons';
import { StyleBuilder } from './StyleBuilder';
import { StyleCard } from './StyleCard';

const FILTERS = ['All', 'Editing', 'Exported', 'Draft'] as const;
type Filter = (typeof FILTERS)[number];
export type ServerState = 'checking' | 'up' | 'down' | 'preview' | 'locked';
export const SERVER_TEXT: Record<ServerState, string> = { checking: 'Checking the render server', up: 'Render server connected', down: 'Render server offline', preview: 'Preview: nothing renders here', locked: 'Locked: enter the passcode' };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** A project's frame at its true shape: real footage when we have it, a stand-in otherwise. */
function Frame({ p, size }: { p: Project; size: 'lg' | 'sm' }) {
  const r = ratioOf(p.aspect);
  const box = { aspectRatio: String(r), height: r >= 1 ? undefined : size === 'lg' ? '100%' : '86%', width: r >= 1 ? (size === 'lg' ? '100%' : '86%') : undefined };
  return p.thumb
    ? <video className="clipthumb" style={{ ...box, objectFit: 'cover', background: '#000' }} src={`${p.thumb}#t=1`} muted playsInline preload="metadata" />
    : <SceneThumb hue={p.hue} person style={box} />;
}

const ROWS: { kind: TrackKind; label: string }[] = [
  { kind: 'key', label: 'Key line' }, { kind: 'setup', label: 'Setup' }, { kind: 'labels', label: 'Labels' },
  { kind: 'overlay', label: 'Graphics' }, { kind: 'broll', label: 'B-roll' }, { kind: 'aroll', label: 'A-roll' },
  { kind: 'captions', label: 'Captions' }, { kind: 'sfx', label: 'Sound' }, { kind: 'music', label: 'Music' },
];

/** The project's real tracks, drawn small: where the cuts, captions and sounds sit. */
function MiniTimeline({ s }: { s: ProjectSummary }) {
  const rows = ROWS.filter((r) => s.tracks.some((t) => t.kind === r.kind));
  return (
    <div className="mini" aria-label="Timeline overview">
      {rows.map((r) => {
        const spans = s.tracks.find((t) => t.kind === r.kind)!.spans;
        return (
          <div key={r.kind} className="mini-row">
            <span className="mini-label">{r.label}</span>
            <div className="mini-lane">
              {spans.map(([a, b], i) => (
                <i key={i} className={`mini-span k-${r.kind}`} style={{ left: `${(a / s.duration) * 100}%`, width: `max(2px, ${((b - a) / s.duration) * 100}%)` }} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProjectCard({ p }: { p: Project }) {
  const openProject = useStore((s) => s.openProject);
  const styles = useStore((s) => s.styles);
  const style = styles.find((st) => st.id === p.templateId);
  return (
    <button className="proj" onClick={() => openProject(p.id)}>
      <div className="plate">
        <Frame p={p} size="sm" />
        <span className="tc tnum">{clock(p.duration)}</span>
      </div>
      <strong>{p.title}</strong>
      <div className="meta">
        <span className="state" data-s={p.status}>{p.status}</span>
        <span>{p.aspect}</span>
        {style && <span>{style.name}</span>}
        <span>{p.updated}</span>
      </div>
    </button>
  );
}

/** Start page: pick up the last edit, start a new one from footage or a template. */
export function HomePage() {
  const projects = useStore((s) => s.projects);
  const styles = useStore((s) => s.styles);
  const openProject = useStore((s) => s.openProject);
  const openWizard = useStore((s) => s.openWizard);
  const setHome = useStore((s) => s.setHome);
  const query = useStore((s) => s.query);
  const setQuery = useStore((s) => s.setQuery);
  const [over, setOver] = useState(false);
  const [filter, setFilter] = useState<Filter>('All');
  const input = useRef<HTMLInputElement>(null);

  const take = async (files: FileList | null) => {
    if (!files?.length) return;
    openWizard(await toUploaded(files));
  };

  const last = projects[0]; // most recently edited first
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => (filter === 'All' || p.status === filter) && (!q || p.title.toLowerCase().includes(q)));
  }, [projects, filter, query]);
  const own = styles.filter((s) => s.origin !== 'builtin');
  const strip = [...own.slice(-2).reverse(), ...styles.filter((s) => s.origin === 'builtin')].slice(0, 6);

  return (
    <div className="page-inner">
      <header className="hero">
        <div>
          <p className="kicker">Cutroom</p>
          <h1>Drop the footage. <em>Pick the style.</em></h1>
        </div>
        <section
          className={`drop ${over ? 'over' : ''}`}
          aria-label="New video"
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
        >
          <span className="drop-icon" aria-hidden><I.Upload size={20} /></span>
          <div className="drop-text">
            <strong>{over ? 'Let go to start a video' : 'Drop footage here to start a video'}</strong>
            <span>A-roll, B-roll, script or music, up to 10 GB a file</span>
          </div>
          <div className="drop-actions">
            <button className="btn btn-primary" onClick={() => input.current?.click()}>Choose files</button>
            <button className="btn btn-ghost" onClick={() => openWizard()}>Try with a sample</button>
          </div>
          <input ref={input} type="file" multiple hidden accept="video/*,audio/*,image/*,.doc,.docx,.txt,.md" onChange={(e) => take(e.target.files)} />
        </section>
      </header>

      <section aria-labelledby="h-styles">
        <div className="sec-head">
          <h2 id="h-styles">Start from a style</h2>
          <button className="link" onClick={() => setHome('templates')}>All {styles.length} styles</button>
        </div>
        <div className="strip">
          {strip.map((s) => <StyleCard key={s.id} style={s} compact onPick={() => openWizard([], s.id)} />)}
        </div>
      </section>

      {last && (
        <section className="resume" aria-labelledby="resume-title">
          <button className="resume-frame" onClick={() => openProject(last.id)} aria-label={`Open ${last.title}`}>
            <Frame p={last} size="lg" />
            <span className="tc tnum">{clock(last.duration)}</span>
          </button>
          <div className="resume-info">
            <p className="kicker">Continue editing</p>
            <h2 id="resume-title">{last.title}</h2>
            <div className="meta">
              <span className="state" data-s={last.status}>{last.status}</span>
              <span>{last.aspect}</span>
              <span>Edited {last.updated.toLowerCase()}</span>
            </div>
            {last.summary && <MiniTimeline s={last.summary} />}
            {last.summary?.lastChange && <p className="last-change"><I.Spark size={14} /> <span>{last.summary.lastChange}</span></p>}
            <div><button className="btn btn-primary btn-lg" onClick={() => openProject(last.id)}>Resume editing</button></div>
          </div>
        </section>
      )}

      <section aria-labelledby="h-projects">
        <div className="sec-head">
          <h2 id="h-projects">Projects</h2>
          <div className="seg" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f}<span className="tnum">{f === 'All' ? projects.length : projects.filter((p) => p.status === f).length}</span>
              </button>
            ))}
          </div>
        </div>
        {shown.length ? (
          <div className="projects">{shown.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        ) : (
          <div className="empty">
            <strong>{query ? `Nothing called “${query.trim()}”` : `No ${filter.toLowerCase()} videos`}</strong>
            <button className="btn btn-ghost" onClick={() => { setQuery(''); setFilter('All'); }}>Show all projects</button>
          </div>
        )}
      </section>
    </div>
  );
}

/** Every built-in template, or the creator's own styles. */
export function StylesPage({ mine }: { mine: boolean }) {
  const styles = useStore((s) => s.styles);
  const openWizard = useStore((s) => s.openWizard);
  const addStyle = useStore((s) => s.addStyle);
  const removeStyle = useStore((s) => s.removeStyle);
  const setHome = useStore((s) => s.setHome);
  const [building, setBuilding] = useState(false);
  const [pace, setPace] = useState<'All' | EditStyle['cut']['pace']>('All');
  const list = styles.filter((s) => (mine ? s.origin !== 'builtin' : s.origin === 'builtin') && (pace === 'All' || s.cut.pace === pace));
  const copy = (s: EditStyle) => { addStyle(forkStyle(s, uid('style'))); setHome('styles'); };

  return (
    <div className="page-inner">
      <header className="page-head">
        <div>
          <h1>{mine ? 'My styles' : 'Templates'}</h1>
          <p>{mine
            ? 'Editing styles you made: described in words, read from a video, or saved from an edit. Use them on any new video.'
            : 'Each template is a full editing style: pace, captions, camera, B-roll and sound. Use one as it is, or copy it and change anything.'}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setBuilding(true)}><I.Plus /> New style</button>
      </header>
      <div className="seg" role="group" aria-label="Pace">
        {(['All', 'Fast', 'Steady', 'Calm'] as const).map((p) => <button key={p} aria-pressed={pace === p} onClick={() => setPace(p)}>{p === 'All' ? 'Any pace' : p}</button>)}
      </div>
      {list.length ? (
        <div className="gallery">
          {list.map((s) => (
            <StyleCard key={s.id} style={s} onPick={() => openWizard([], s.id)} actions={
              <>
                <button className="btn btn-primary" onClick={() => openWizard([], s.id)}>Use</button>
                {mine
                  ? <button className="btn btn-ghost" onClick={() => removeStyle(s.id)} aria-label={`Delete ${s.name}`}><I.Trash size={14} /> Delete</button>
                  : <button className="btn btn-ghost" onClick={() => copy(s)}><I.Copy size={14} /> Copy to my styles</button>}
              </>
            } />
          ))}
        </div>
      ) : (
        <div className="empty">
          <strong>{mine && pace === 'All' ? 'No styles of your own yet' : 'No styles at this pace'}</strong>
          {mine && pace === 'All'
            ? <p>Describe the edit you want, hand over a reel edited the way you like, or copy a template and change it.</p>
            : null}
          {mine && pace === 'All'
            ? <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-primary" onClick={() => setBuilding(true)}>Make a style</button><button className="btn" onClick={() => setHome('templates')}>Browse templates</button></div>
            : <button className="btn btn-ghost" onClick={() => setPace('All')}>Show every pace</button>}
        </div>
      )}
      {building && <StyleBuilder onClose={() => setBuilding(false)} onMade={() => setHome('styles')} />}
    </div>
  );
}
