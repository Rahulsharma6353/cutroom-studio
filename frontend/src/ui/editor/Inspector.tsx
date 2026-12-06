'use client';
import type { Clip } from '@shared/types';
import { timecode } from '@shared/util';
import { TRACKS, useStore } from '../../store/useStore';
import { I } from '../icons';

function Num({ label, value, min, max, step, unit, onChange, onStart }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (n: number) => void; onStart: () => void }) {
  return (
    <label className="ctrl-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onPointerDown={onStart} onKeyDown={onStart} onChange={(e) => onChange(+e.target.value)} />
      <output className="tnum">{unit === '%' ? `${Math.round(value * 100)}%` : `${value.toFixed(step < 1 ? 2 : 0)}${unit ?? ''}`}</output>
    </label>
  );
}

/** Settings for the selected clip: timing, zoom, opacity, and the words on a graphic. */
export function Inspector() {
  const clips = useStore((s) => s.clips);
  const selected = useStore((s) => s.selectedClipIds);
  const assets = useStore((s) => s.assets);
  const update = useStore((s) => s.updateClip);
  const begin = useStore((s) => s.beginGesture);
  const del = useStore((s) => s.deleteSelected);
  const dup = useStore((s) => s.duplicateSelected);
  const setPlayhead = useStore((s) => s.setPlayhead);
  const picked = clips.filter((c) => selected.includes(c.id));

  if (!picked.length) {
    return (
      <div className="inspect-empty">
        <I.Sliders size={22} />
        <strong>No clip selected</strong>
        <p>Click a clip on the timeline to change its timing, zoom, opacity or text. Shift-click to pick several.</p>
      </div>
    );
  }
  if (picked.length > 1) {
    const a = Math.min(...picked.map((c) => c.start));
    const b = Math.max(...picked.map((c) => c.start + c.duration));
    return (
      <div className="inspect">
        <div className="inspect-head"><strong>{picked.length} clips</strong><small className="tnum">{timecode(a)}–{timecode(b)}</small></div>
        <div className="inspect-actions">
          <button className="btn" onClick={dup}><I.Copy size={14} /> Duplicate</button>
          <button className="btn" onClick={del}><I.Trash size={14} /> Delete</button>
        </div>
        <p className="note">Pick one clip to change its settings, or ask the editor to change all of them.</p>
      </div>
    );
  }

  const c = picked[0];
  const track = TRACKS.find((t) => t.id === c.trackId);
  const asset = assets.find((a) => a.id === c.assetId);
  const kind = track?.kind ?? 'aroll';
  const set = (patch: Partial<Clip>) => update(c.id, patch);
  const g = c.graphic;
  const canZoom = kind === 'aroll';
  const canFade = kind === 'broll' || kind === 'overlay';
  const maxIn = asset && asset.duration > 0 ? Math.max(0, asset.duration - c.duration) : 0;

  return (
    <div className="inspect">
      <div className="inspect-head">
        <strong>{c.label}</strong>
        <small>{track?.label}{asset?.credit ? ` · ${asset.credit}` : ''}{c.changeSetId ? ' · placed by the editor' : ''}</small>
      </div>

      <div className="group">
        <div className="group-title">Timing</div>
        <Num label="Starts at" value={c.start} min={0} max={Math.max(c.start, 120)} step={0.05} unit=" s" onStart={begin} onChange={(start) => set({ start })} />
        <Num label="Length" value={c.duration} min={0.2} max={Math.max(c.duration, asset && asset.duration > 0 ? asset.duration - c.in : 30)} step={0.05} unit=" s" onStart={begin} onChange={(duration) => set({ duration })} />
        {maxIn > 0 && <Num label="Source from" value={Math.min(c.in, maxIn)} min={0} max={maxIn} step={0.05} unit=" s" onStart={begin} onChange={(v) => set({ in: v })} />}
        <button className="btn btn-ghost" onClick={() => setPlayhead(c.start)}>Go to this clip</button>
      </div>

      {(canZoom || canFade) && (
        <div className="group">
          <div className="group-title">Picture</div>
          {canZoom && <Num label="Zoom" value={c.zoom ?? 1} min={1} max={1.6} step={0.01} unit="%" onStart={begin} onChange={(zoom) => set({ zoom: zoom <= 1.001 ? undefined : zoom })} />}
          {canFade && <Num label="Opacity" value={c.opacity ?? 1} min={0.1} max={1} step={0.01} unit="%" onStart={begin} onChange={(opacity) => set({ opacity: opacity >= 0.995 ? undefined : opacity })} />}
        </div>
      )}

      {g && g.component !== 'UI' && g.component !== 'Labels' && (
        <div className="group">
          <div className="group-title">Text</div>
          <label className="field"><span>{g.component === 'List' ? 'Heading' : 'Words'}</span>
            <input className="input" value={g.text} onFocus={begin} onChange={(e) => set({ graphic: { ...g, text: e.target.value }, label: g.component === 'List' ? c.label : e.target.value || c.label })} />
          </label>
          {(g.component === 'LowerThird' || g.component === 'BigWord') && (
            <label className="field"><span>{g.component === 'BigWord' ? 'Small line above' : 'Second line'}</span>
              <input className="input" value={g.sub ?? ''} onFocus={begin} onChange={(e) => set({ graphic: { ...g, sub: e.target.value || undefined } })} />
            </label>
          )}
          {g.items && (
            <label className="field"><span>Rows, one per line</span>
              <textarea className="textarea" rows={Math.min(5, g.items.length + 1)} value={g.items.join('\n')} onFocus={begin} onChange={(e) => set({ graphic: { ...g, items: e.target.value.split('\n') } })} />
            </label>
          )}
          <div className="ctrl-row"><span>Colour</span><span /><input type="color" value={g.color ?? '#ffffff'} onPointerDown={begin} onChange={(e) => set({ graphic: { ...g, color: e.target.value } })} aria-label="Graphic colour" /></div>
          <div className="ctrl-row"><span>Covers the speaker</span><span /><button className="switch" role="switch" aria-checked={!!g.slide} aria-label="Covers the speaker" onClick={() => { begin(); set({ graphic: { ...g, slide: !g.slide } }); }} /></div>
        </div>
      )}
      {g?.component === 'UI' && (
        <div className="group">
          <div className="group-title">Card</div>
          <div className="ctrl-row"><span>Side</span>
            <div className="seg" role="group" aria-label="Side">{(['auto', 'left', 'right'] as const).map((p) => <button key={p} aria-pressed={(g.place ?? 'auto') === p} onClick={() => { begin(); set({ graphic: { ...g, place: p } }); }}>{p.charAt(0).toUpperCase() + p.slice(1)}</button>)}</div><span />
          </div>
          {g.value !== undefined && <label className="field"><span>Value</span><input className="input" value={g.value} onFocus={begin} onChange={(e) => set({ graphic: { ...g, value: e.target.value } })} /></label>}
        </div>
      )}

      <div className="inspect-actions">
        <button className="btn" onClick={dup}><I.Copy size={14} /> Duplicate</button>
        <button className="btn" onClick={del}><I.Trash size={14} /> Delete</button>
      </div>
    </div>
  );
}
