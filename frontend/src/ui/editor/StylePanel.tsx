'use client';
import { useState } from 'react';
import { styleFacts, type BrollMode, type MusicMood, type Pace, type SfxKind } from '@shared/style';
import type { Look } from '@shared/types';
import { currentStyle, recutDue, useStore } from '../../store/useStore';
import { I } from '../icons';
import { StyleCard } from '../StyleCard';

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="seg seg-fill" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}
function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="opt">
      <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}

const PACES = [['Calm', 'Calm'], ['Steady', 'Steady'], ['Fast', 'Fast']] as const satisfies readonly (readonly [Pace, string])[];
const PACE_NOTE: Record<Pace, string> = { Calm: 'Keeps breaths under 0.8 s', Steady: 'Keeps breaths under half a second', Fast: 'Every pause out' };
const GRADES = [['none', 'Natural'], ['cinematic', 'Cinematic'], ['mono', 'Mono'], ['punchy', 'Punchy']] as const satisfies readonly (readonly [Look['grade'], string])[];
const LAYOUTS = [['full', 'Full'], ['split', 'Split'], ['framed', 'Framed']] as const satisfies readonly (readonly [Look['brollLayout'], string])[];
const BROLL = [['none', 'None'], ['stock', 'Stock'], ['generated', 'AI scenes']] as const satisfies readonly (readonly [BrollMode, string])[];
const MUSIC = [['none', 'None'], ['calm', 'Calm'], ['upbeat', 'Upbeat'], ['dramatic', 'Dramatic']] as const satisfies readonly (readonly [MusicMood, string])[];
const SFX = [['none', 'None'], ['whoosh', 'Whoosh'], ['pop', 'Pop'], ['hit', 'Hit'], ['riser', 'Riser']] as const satisfies readonly (readonly [SfxKind, string])[];

/** The project's editing style, every setting open: look changes show at once, cut changes on a re-cut. */
export function StylePanel() {
  const style = useStore((s) => s.style);
  const look = useStore((s) => s.look);
  const captions = useStore((s) => s.captions);
  const styles = useStore((s) => s.styles);
  const due = useStore(recutDue);
  const canRecut = useStore((s) => !!s.uncut);
  const update = useStore((s) => s.updateStyle);
  const begin = useStore((s) => s.beginGesture);
  const recut = useStore((s) => s.recut);
  const applyStyle = useStore((s) => s.applyStyle);
  const saveStyle = useStore((s) => s.saveStyle);
  const setLeftTab = useStore((s) => s.setLeftTab);
  const [switching, setSwitching] = useState(false);
  const [name, setName] = useState('');
  const [savedAs, setSavedAs] = useState('');
  const explainer = style.layout === 'explainer';
  const own = style.origin !== 'builtin';
  const live = currentStyle({ style, captions, look });
  const setLook = (patch: Partial<Look>) => { begin(); update({ look: patch }); };

  if (switching) {
    return (
      <>
        <div className="row-between">
          <strong style={{ fontSize: 13 }}>Switch style</strong>
          <button className="btn btn-ghost" onClick={() => setSwitching(false)}><I.Back size={14} /> Back</button>
        </div>
        <p className="note" style={{ margin: 0 }}>Picking a style cuts your original footage again in it. Undo brings this cut back.</p>
        <div className="style-list">
          {[...styles.filter((s) => s.origin !== 'builtin').reverse(), ...styles.filter((s) => s.origin === 'builtin')].map((s) => (
            <StyleCard key={s.id} style={s} compact selected={s.id === style.id} onPick={() => { applyStyle(s.id, canRecut); setSwitching(false); }} />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="style-now">
        <div className="style-now-face" style={{ background: style.card.bg }}><span style={{ color: style.card.ink }}>Aa</span></div>
        <div>
          <strong>{style.name}</strong>
          <small>{styleFacts(live).slice(0, 3).join(' · ')}</small>
        </div>
        <button className="btn" onClick={() => setSwitching(true)}>Switch</button>
      </div>

      {due && (
        <div className="recut" role="status">
          <span>The cut settings changed. Cut the footage again to see them.</span>
          <button className="btn btn-primary" onClick={recut}><I.Refresh size={14} /> Re-cut</button>
        </div>
      )}

      <div className="group">
        <div className="group-title">Cut<em>applies on re-cut</em></div>
        <Seg label="Pace" value={style.cut.pace} options={PACES} onChange={(pace) => update({ cut: { pace } })} />
        <small className="hint">{PACE_NOTE[style.cut.pace]}</small>
        <Toggle label="Remove pauses" on={style.cut.removePauses} onChange={(removePauses) => update({ cut: { removePauses } })} />
        <Toggle label="Remove filler words" hint="um, uh" on={style.cut.removeFillers} onChange={(removeFillers) => update({ cut: { removeFillers } })} />
      </div>

      <div className="group">
        <div className="group-title">Captions</div>
        <div className="opt">
          <span><strong>{explainer ? 'Text layers' : captions.enabled ? `${captions.font}, ${captions.wordsPerLine} word${captions.wordsPerLine > 1 ? 's' : ''} a line` : 'Off'}</strong><small>{explainer ? 'Setup and key lines sit on their own layers' : 'Font, size, colours and animation'}</small></span>
          <button className="btn" onClick={() => setLeftTab('captions')}>Edit</button>
        </div>
      </div>

      <div className="group">
        <div className="group-title">Look</div>
        <Seg label="Colour grade" value={look.grade} options={GRADES} onChange={(grade) => setLook({ grade })} />
        <Toggle label="Vignette" on={look.vignette} onChange={(vignette) => setLook({ vignette })} />
        <div className="opt">
          <span><strong>Accent colour</strong><small>Graphics and highlights</small></span>
          <input type="color" value={look.accent} onPointerDown={begin} onChange={(e) => update({ look: { accent: e.target.value } })} aria-label="Accent colour" />
        </div>
      </div>

      <div className="group">
        <div className="group-title">Camera</div>
        <Toggle label="Slow push-in" hint="Every shot drifts closer" on={!!look.pushIn} onChange={(pushIn) => setLook({ pushIn })} />
        <Toggle label="Punch in on alternate cuts" hint="Hides jump cuts" on={!!look.punchAlternate} onChange={(punchAlternate) => setLook({ punchAlternate })} />
        <Toggle label="Settle in at the start" on={!!look.introSettle} onChange={(introSettle) => setLook({ introSettle })} />
        {!explainer && <Toggle label="Punch-in zoom on the key moment" hint="Applies on re-cut" on={style.camera.punchIn} onChange={(punchIn) => update({ camera: { punchIn } })} />}
      </div>

      {!explainer && (
        <>
          <div className="group">
            <div className="group-title">B-roll and graphics<em>applies on re-cut</em></div>
            <Seg label="B-roll" value={style.broll.mode} options={BROLL} onChange={(mode) => update({ broll: { mode } })} />
            <div className="opt"><span><strong>B-roll layout</strong></span><Seg label="B-roll layout" value={look.brollLayout} options={LAYOUTS} onChange={(brollLayout) => setLook({ brollLayout })} /></div>
            <Toggle label="Lists" hint="Numbered points become a list" on={style.graphics.list} onChange={(list) => update({ graphics: { list } })} />
            <Toggle label="Big word" hint="The strongest word fills the frame" on={style.graphics.bigWord} onChange={(bigWord) => update({ graphics: { bigWord } })} />
          </div>

          <div className="group">
            <div className="group-title">Sound<em>applies on re-cut</em></div>
            <span className="sub">Music</span>
            <Seg label="Music" value={style.sound.music} options={MUSIC} onChange={(music) => update({ sound: { music } })} />
            <span className="sub">Sound on cuts</span>
            <Seg label="Sound on cuts" value={style.sound.sfx} options={SFX} onChange={(sfx) => update({ sound: { sfx } })} />
            <Toggle label="Sound design" hint="Typing, pops and risers on key words" on={style.sound.design} onChange={(design) => update({ sound: { design } })} />
          </div>
        </>
      )}

      <div className="group">
        <div className="group-title">Keep this style</div>
        <label className="field">
          <span>{own ? 'Name' : 'Save a copy as'}</span>
          <input className="input" value={name} onChange={(e) => { setName(e.target.value); setSavedAs(''); }} placeholder={own ? style.name : `${style.name} (mine)`} />
        </label>
        <button className="btn" onClick={() => { saveStyle(name); setSavedAs(name.trim() || (own ? style.name : `${style.name} (mine)`)); setName(''); }}>{own ? 'Save changes' : 'Save to my styles'}</button>
        {savedAs && <small className="hint" role="status">Saved as “{savedAs}”. It’s in My styles and New video.</small>}
      </div>
      {canRecut && !due && <button className="btn btn-ghost" onClick={recut}><I.Refresh size={14} /> Cut the footage again</button>}
    </>
  );
}
