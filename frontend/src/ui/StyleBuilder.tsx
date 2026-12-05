'use client';
import { useEffect, useRef, useState } from 'react';
import { BUILTIN_STYLES, findStyle, forkStyle, paceFromCuts, type EditStyle } from '@shared/style';
import { uid } from '@shared/util';
import { describeStyle, online, startReferenceStyle, uploadFile, waitForJob, type ReferenceResult } from '../lib/api';
import { useStore } from '../store/useStore';
import { I } from './icons';
import { StyleCard } from './StyleCard';

type Mode = 'describe' | 'reference';
const EXAMPLES = [
  'Fast cuts, bold yellow captions in all caps, two words at a time, whoosh on every cut, upbeat music',
  'Calm documentary feel, cinematic grade, minimal captions at the bottom, B-roll in a frame, calm music',
  'Hinglish captions, red highlights, punch-in zooms, big word slides, no music',
];

/** Make a style of your own: say what you want, or hand over a video edited the way you like. */
export function StyleBuilder({ onClose, onMade, inVideo }: { onClose: () => void; onMade?: (style: EditStyle) => void; /** Opened while setting up a video: saving returns to it. */ inVideo?: boolean }) {
  const addStyle = useStore((s) => s.addStyle);
  const openWizard = useStore((s) => s.openWizard);
  const [mode, setMode] = useState<Mode>('describe');
  const [baseId, setBaseId] = useState(BUILTIN_STYLES[0].id);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [made, setMade] = useState<EditStyle | null>(null);
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const bases = BUILTIN_STYLES.filter((b) => b.layout === 'captions');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fromWords = async () => {
    setError(''); setBusy('Reading your description');
    try {
      const style = await describeStyle(text.trim(), baseId);
      setMade(name.trim() ? { ...style, name: name.trim() } : style);
      setNote('Built from your description. Every setting can be changed in the editor’s Style panel.');
    } catch { setError('Couldn’t build that style. Try describing it another way.'); }
    setBusy(null);
  };

  const fromVideo = async () => {
    if (!file) return;
    setError('');
    const label = name.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    try {
      if (!online()) {
        // Preview build: nothing is uploaded or analysed, so the style starts as a copy of the chosen one.
        const base = findStyle(BUILTIN_STYLES, baseId);
        setMade({ ...forkStyle(base, uid('style'), label), origin: 'reference', description: `A copy of ${base.name}, ready to adjust.` });
        setNote(`This preview can’t analyse video, so this starts as a copy of ${base.name}. On the live app the cutting pace, colour and caption look are read from your file.`);
        setBusy(null);
        return;
      }
      setBusy('Uploading the reference');
      const up = await uploadFile(file, 'broll', (p) => setBusy(`Uploading the reference, ${Math.round(p * 100)}%`));
      const { jobId } = await startReferenceStyle(up.id, label, baseId);
      const res = await waitForJob<ReferenceResult>(jobId, (j) => setBusy(j.steps[Math.min(j.step, j.steps.length - 1)] ?? 'Reading the video'));
      const perMin = Math.round((res.metrics.cuts / Math.max(1, res.metrics.duration)) * 60);
      setMade(res.style);
      setNote(res.read === 'frames'
        ? `Found ${res.metrics.cuts} cuts (${perMin} a minute, ${paceFromCuts(perMin).toLowerCase()} pace) and read the caption look and colour from its frames.`
        : `Found ${res.metrics.cuts} cuts (${perMin} a minute, ${paceFromCuts(perMin).toLowerCase()} pace) and measured the colour. The caption look wasn’t read from the frames, so it starts from ${findStyle(BUILTIN_STYLES, baseId).name}: adjust it in the Style panel.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t read that video. Try another file.');
    }
    setBusy(null);
  };

  const keep = (thenUse: boolean) => {
    if (!made) return;
    addStyle(made);
    onMade?.(made);
    onClose();
    if (thenUse) openWizard([], made.id);
  };

  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="sb-title" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog builder">
        <div className="dialog-head">
          <h2 id="sb-title">{made ? 'Your new style' : 'Make your own style'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><I.X /></button>
        </div>

        {made ? (
          <div className="dialog-body builder-done">
            <StyleCard style={made} />
            <div className="builder-side">
              <label className="field"><span>Name</span><input className="input input-lg" value={made.name} onChange={(e) => setMade({ ...made, name: e.target.value })} /></label>
              <p className="note">{note}</p>
              <button className="btn btn-ghost" onClick={() => { setMade(null); setNote(''); }}><I.Back size={14} /> Start again</button>
            </div>
          </div>
        ) : (
          <div className="dialog-body builder-body">
            <div className="seg seg-wide" role="group" aria-label="How to make it">
              <button aria-pressed={mode === 'describe'} onClick={() => setMode('describe')}><I.Wand size={14} /> Describe it</button>
              <button aria-pressed={mode === 'reference'} onClick={() => setMode('reference')}><I.Film size={14} /> Copy a video’s style</button>
            </div>

            {mode === 'describe' ? (
              <>
                <label className="field">
                  <span>What should your edits look and feel like?</span>
                  <textarea className="textarea" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Pace, captions, colours, camera moves, B-roll, music…" />
                </label>
                <div className="suggest">{EXAMPLES.map((ex) => <button key={ex} onClick={() => setText(ex)}>{ex}</button>)}</div>
              </>
            ) : (
              <label className={`dropzone ${file ? 'filled' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('video/')) setFile(f); }}>
                <I.Upload size={20} />
                <strong>{file ? file.name : 'Drop a finished video edited the way you like'}</strong>
                <span>{file ? 'Choose another file to replace it' : 'One of your own reels works best. Its cutting pace, colour and caption look are read from it; none of its footage is reused.'}</span>
                <input ref={input} type="file" hidden accept="video/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            )}

            <div className="builder-row">
              <label className="field"><span>Name (optional)</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. TezScroll news" /></label>
              <label className="field"><span>Start from</span>
                <select className="select" value={baseId} onChange={(e) => setBaseId(e.target.value)}>{bases.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
              </label>
            </div>
            {error && <p className="form-err" role="alert">{error}</p>}
          </div>
        )}

        <div className="dialog-foot">
          <span className="foot-note">{busy ? <><span className="spinner" style={{ display: 'inline-block', verticalAlign: -2, marginRight: 8 }} />{busy}</> : made ? 'Saved styles appear under My styles and in New video.' : 'Anything not mentioned keeps the starting style’s setting.'}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {made ? (
              <>
                {inVideo
                  ? <button className="btn btn-primary" onClick={() => keep(false)}>Save and use it</button>
                  : <><button className="btn" onClick={() => keep(false)}>Save style</button><button className="btn btn-primary" onClick={() => keep(true)}>Save and start a video</button></>}
              </>
            ) : (
              <>
                <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
                {mode === 'describe'
                  ? <button className="btn btn-primary" disabled={!text.trim() || !!busy} onClick={fromWords}>Build style</button>
                  : <button className="btn btn-primary" disabled={!file || !!busy} onClick={fromVideo}>Read this video</button>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
