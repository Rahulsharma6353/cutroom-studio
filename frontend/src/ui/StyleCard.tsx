'use client';
import { useRef } from 'react';
import { styleFacts, type EditStyle } from '@shared/style';

/** A few words set the way this style sets captions: its font, case, colours and box. */
export function CaptionSample({ style, scale = 1 }: { style: EditStyle; scale?: number }) {
  const c = style.captions;
  const explainer = style.layout === 'explainer';
  const boxed = c.backgroundOpacity > 0.3 && !explainer;
  const words = style.card.sample.slice(0, 3);
  const size = Math.max(13, Math.min(30, c.size * 2.9)) * scale;
  return (
    <span
      className="cap-sample"
      style={{
        fontFamily: `'${explainer ? 'Inter' : c.font}', sans-serif`,
        fontWeight: explainer ? 800 : c.weight,
        fontSize: size,
        textTransform: c.uppercase && !explainer ? 'uppercase' : 'none',
        color: explainer ? style.card.ink : c.fill,
        WebkitTextStroke: !explainer && c.strokeWidth ? `${Math.min(1.4, c.strokeWidth * 0.4)}px ${c.stroke}` : undefined,
        paintOrder: 'stroke fill',
      }}
    >
      {words.map((w, i) => {
        const key = i === Math.min(1, words.length - 1);
        return (
          <span
            key={i}
            style={{
              color: explainer ? undefined : key && c.highlightMode !== 'none' ? c.highlight : undefined,
              fontStyle: explainer && i === 0 ? 'italic' : undefined,
              fontWeight: explainer && i === 0 ? 500 : undefined,
              background: boxed ? c.background : undefined,
              padding: boxed ? '0.12em 0.4em' : undefined,
              borderRadius: boxed ? '0.3em' : undefined,
            }}
          >
            {w}
          </span>
        );
      })}
    </span>
  );
}

const ORIGIN_TAG: Record<EditStyle['origin'], string | null> = { builtin: null, custom: 'Yours', reference: 'From a video' };

/** One editing style in a gallery: a live look at its captions, what it does, and what to do with it. */
export function StyleCard({ style, selected, onPick, actions, compact }: { style: EditStyle; selected?: boolean; onPick?: () => void; actions?: React.ReactNode; compact?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const tag = ORIGIN_TAG[style.origin];
  const facts = styleFacts(style).slice(0, compact ? 2 : 4);
  const play = (on: boolean) => {
    const v = video.current;
    if (!v) return;
    if (on) v.play().catch(() => {});
    else { v.pause(); v.currentTime = 0; }
  };
  return (
    <article className={`scard ${compact ? 'compact' : ''} ${selected ? 'picked' : ''}`} onMouseEnter={() => play(true)} onMouseLeave={() => play(false)}>
      <button type="button" className="scard-face" style={{ background: style.card.bg }} onClick={onPick} aria-pressed={selected} aria-label={`${style.name}: ${style.description}`}>
        {style.card.previewVideo
          ? <video ref={video} src={style.card.previewVideo} muted loop playsInline preload="metadata" />
          : <CaptionSample style={style} scale={compact ? 0.72 : 1} />}
        {tag && <span className="scard-tag">{tag}</span>}
        <span className="scard-pace">{style.cut.pace}</span>
      </button>
      <div className="scard-info">
        <strong>{style.name}</strong>
        {!compact && <p>{style.description}</p>}
        <ul className="facts">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
        {actions && <div className="scard-actions">{actions}</div>}
      </div>
    </article>
  );
}
