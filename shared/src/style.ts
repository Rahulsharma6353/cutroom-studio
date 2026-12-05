// An editing style is one file: how the cut is paced, how captions look, how the camera
// moves, where B-roll and graphics go, and what the sound does. Built-in templates, styles
// the creator describes in words, and styles read off a reference video are all this same
// shape, so one engine cuts every one of them and every field can be changed afterwards.

import { CAPTION_PRESETS, captionsFromPreset, TEMPLATES } from './sample';
import type { AspectRatio, CaptionSettings, Look, Pause, Template } from './types';

export type Pace = 'Calm' | 'Steady' | 'Fast';
export type MusicMood = 'none' | 'calm' | 'upbeat' | 'dramatic';
export type SfxKind = 'none' | 'whoosh' | 'pop' | 'hit' | 'riser';
export type BrollMode = 'none' | 'stock' | 'generated';

export interface EditStyle {
  id: string;
  name: string;
  description: string;
  /** builtin: ships with the app · custom: made or changed by the creator · reference: read off an uploaded video. */
  origin: 'builtin' | 'custom' | 'reference';
  /** The style this one started from, if any. */
  basedOn?: string;
  /** How text is laid out at first cut: flowing captions, or explainer text layers. */
  layout: 'captions' | 'explainer';
  /** Shapes the style is made for (all when unset). */
  aspects?: AspectRatio[];
  cut: {
    pace: Pace;
    removePauses: boolean;
    removeFillers: boolean;
  };
  captions: CaptionSettings;
  look: Look;
  camera: {
    /** A punch-in zoom on the strongest stretch of the take. */
    punchIn: boolean;
  };
  broll: { mode: BrollMode };
  graphics: {
    list: boolean;
    bigWord: boolean;
  };
  sound: {
    /** Typing, pops and risers placed on key words and numbers. */
    design: boolean;
    sfx: SfxKind;
    music: MusicMood;
  };
  /** How the style shows in the gallery. */
  card: { bg: string; ink: string; sample: string[]; hue: number; previewVideo?: string };
}

/** Pauses shorter than this stay in the cut: a calm style breathes, a fast one doesn't. */
export const PACE_KEEP: Record<Pace, number> = { Calm: 0.8, Steady: 0.45, Fast: 0 };

/** Reads a template's first-pass recipe into the style fields. */
export function styleFromTemplate(t: Template): EditStyle {
  const p = t.firstPass.toLowerCase();
  const music: MusicMood = !/music/.test(p) ? 'none' : /calm/.test(p) ? 'calm' : /dramatic/.test(p) ? 'dramatic' : 'upbeat';
  const sfx: SfxKind = /whoosh/.test(p) ? 'whoosh' : /pop sfx/.test(p) ? 'pop' : /hit sfx/.test(p) ? 'hit' : /riser/.test(p) ? 'riser' : 'none';
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    origin: 'builtin',
    layout: t.layout ?? 'captions',
    aspects: t.aspects,
    cut: { pace: t.pace, removePauses: /pause/.test(p), removeFillers: /filler/.test(p) },
    captions: captionsFromPreset(t.captionPreset, t.layout !== 'explainer' && (/caption/.test(p) || t.layout === undefined)),
    look: { ...t.look },
    camera: { punchIn: /zoom/.test(p) },
    broll: { mode: /story scenes/.test(p) ? 'generated' : /b-roll/.test(p) ? 'stock' : 'none' },
    graphics: { list: /\blist\b/.test(p), bigWord: /big word/.test(p) },
    sound: { design: /sound design/.test(p), sfx, music },
    card: { bg: t.cardBg, ink: t.cardInk, sample: t.sample, hue: t.hue, previewVideo: t.previewVideo },
  };
}

export const BUILTIN_STYLES: EditStyle[] = TEMPLATES.map(styleFromTemplate);
export const HOUSE_STYLE_ID = 'pixel-talk';

export const findStyle = (styles: EditStyle[], id?: string): EditStyle =>
  styles.find((s) => s.id === id) ?? styles.find((s) => s.id === HOUSE_STYLE_ID) ?? BUILTIN_STYLES[0];

/** The style as a request to the editor: the same words a creator could type in chat. */
export function recipeOf(s: EditStyle): string {
  const parts: string[] = [];
  if (s.cut.removePauses && s.cut.removeFillers) parts.push('remove pauses and filler words');
  else if (s.cut.removePauses) parts.push('remove pauses');
  else if (s.cut.removeFillers) parts.push('remove filler words');
  if (s.layout !== 'explainer') {
    if (s.captions.enabled) parts.push('add captions');
    if (s.broll.mode === 'stock') parts.push('add b-roll');
    if (s.broll.mode === 'generated') parts.push('generate story scenes');
    if (s.camera.punchIn) parts.push('add zoom');
    if (s.graphics.list) parts.push('add a list');
    if (s.graphics.bigWord) parts.push('add a big word slide');
    if (s.sound.design) parts.push('add sound design');
    if (s.sound.sfx !== 'none') parts.push(`add ${s.sound.sfx} sfx`);
    if (s.sound.music !== 'none') parts.push(`add ${s.sound.music} music`);
  }
  return parts.join(', ');
}

/** The pauses a style's pace would cut: the short breaths a calmer pace keeps are left out. */
export function pausesToCut(s: EditStyle, pauses: Pause[]): Pause[] {
  const keep = PACE_KEEP[s.cut.pace];
  return pauses.filter((p) => p.d > keep);
}

/** What the style does, in short lines for the gallery and the style panel. */
export function styleFacts(s: EditStyle): string[] {
  const out: string[] = [];
  out.push(`${s.cut.pace} pace`);
  const preset = CAPTION_PRESETS.find((p) => p.id === s.captions.presetId);
  if (s.layout === 'explainer') out.push('Text layers');
  else out.push(s.captions.enabled ? `${preset?.name ?? 'Custom'} captions` : 'No captions');
  if (s.broll.mode === 'stock') out.push('B-roll');
  if (s.broll.mode === 'generated') out.push('AI scenes');
  if (s.camera.punchIn || s.look.punchAlternate || s.look.pushIn) out.push('Camera moves');
  if (s.graphics.list || s.graphics.bigWord) out.push('Graphics');
  if (s.look.grade !== 'none') out.push(`${s.look.grade.charAt(0).toUpperCase()}${s.look.grade.slice(1)} grade`);
  if (s.sound.music !== 'none') out.push(`${s.sound.music.charAt(0).toUpperCase()}${s.sound.music.slice(1)} music`);
  else if (s.sound.design || s.sound.sfx !== 'none') out.push('Sound design');
  return out;
}

/** A copy the creator owns, ready to change. */
export function forkStyle(base: EditStyle, id: string, name?: string): EditStyle {
  return {
    ...base,
    id,
    name: name ?? `${base.name} (mine)`,
    origin: 'custom',
    basedOn: base.origin === 'builtin' ? base.id : base.basedOn,
    cut: { ...base.cut },
    captions: { ...base.captions },
    look: { ...base.look },
    camera: { ...base.camera },
    broll: { ...base.broll },
    graphics: { ...base.graphics },
    sound: { ...base.sound },
    card: { ...base.card, sample: [...base.card.sample], previewVideo: undefined },
  };
}

export type StylePatch = {
  [K in 'cut' | 'captions' | 'look' | 'camera' | 'broll' | 'graphics' | 'sound' | 'card']?: Partial<EditStyle[K]>;
} & Partial<Pick<EditStyle, 'name' | 'description' | 'layout' | 'aspects'>>;

export function patchStyle(s: EditStyle, p: StylePatch): EditStyle {
  return {
    ...s,
    ...(p.name !== undefined ? { name: p.name } : {}),
    ...(p.description !== undefined ? { description: p.description } : {}),
    ...(p.layout !== undefined ? { layout: p.layout } : {}),
    ...(p.aspects !== undefined ? { aspects: p.aspects } : {}),
    cut: { ...s.cut, ...p.cut },
    captions: { ...s.captions, ...p.captions },
    look: { ...s.look, ...p.look },
    camera: { ...s.camera, ...p.camera },
    broll: { ...s.broll, ...p.broll },
    graphics: { ...s.graphics, ...p.graphics },
    sound: { ...s.sound, ...p.sound },
    card: { ...s.card, ...p.card },
  };
}

/** True when a change needs a new cut (not just a new look on the same cut). */
export function needsRecut(a: EditStyle, b: EditStyle): boolean {
  return (
    a.layout !== b.layout ||
    JSON.stringify([a.cut, a.camera, a.broll, a.graphics, a.sound]) !== JSON.stringify([b.cut, b.camera, b.broll, b.graphics, b.sound])
  );
}

// ---------------------------------------------------------------------------
// A style from a description. This is the offline reader: it understands the
// words creators actually use for pace, captions, colour, camera and sound.
// The server's AI director returns the same shape for anything subtler.
// ---------------------------------------------------------------------------

const COLOURS: Record<string, string> = {
  red: '#E5161D', orange: '#F2792B', yellow: '#F7D038', gold: '#F2A93B', amber: '#F2A93B', lime: '#B8F03A', green: '#3DDC58',
  teal: '#22B8A6', cyan: '#19C3E6', blue: '#08A2F7', navy: '#1E3A8A', purple: '#8537BB', violet: '#8B5CF6', pink: '#F472B6',
  magenta: '#E0308C', white: '#FFFFFF', black: '#000000', grey: '#9AA1AE', gray: '#9AA1AE',
};
const FONTS: [RegExp, string][] = [
  [/anton/, 'Anton'], [/bebas/, 'Bebas Neue'], [/figtree/, 'Figtree'], [/\binter\b/, 'Inter'], [/serif/, 'Instrument Serif'],
  [/mukta|devanagari/, 'Mukta'], [/bricolage/, 'Bricolage Grotesque'], [/pixel/, 'Pixelify Sans'],
];
const CAPTION_WORDS: [RegExp, string][] = [
  [/karaoke/, 'karaoke'], [/hindi|hinglish|devanagari/, 'hindi'], [/ticker|news/, 'ticker'], [/minimal|subtle|quiet|clean captions|simple captions/, 'minimal'],
  [/boxed|box captions|on a box|white box/, 'boxed'], [/editorial|serif accent/, 'editorial'], [/pixel/, 'pixel'], [/reveal|fill in/, 'reveal-red'],
  [/story box|small caps/, 'story-box'], [/red (tag|label)/, 'red-label'], [/huge words|cropped|giant captions/, 'cropped-bold'],
  [/bold|punchy captions|big captions|mrbeast|hormozi|pop captions/, 'bold-pop'],
];

const negated = (p: string, word: string) => new RegExp(`\\b(no|without|remove|skip|don.?t (add|use)|zero)\\s+(any\\s+|the\\s+)?${word}`).test(p);

/**
 * Reads a plain-language description ("fast cuts, yellow bold captions, no music, black and white")
 * into a style, starting from `base` so anything not mentioned keeps a sensible value.
 */
export function styleFromDescription(text: string, base: EditStyle, id: string): EditStyle {
  const p = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  let s = forkStyle(base, id, nameFromDescription(text));
  s.description = text.trim().replace(/\s+/g, ' ').slice(0, 160);
  s.layout = 'captions';
  s.aspects = undefined;

  // Pace
  if (/\b(fast|quick|snappy|tight|rapid|high[- ]energy|energetic|punchy)\b/.test(p)) s = patchStyle(s, { cut: { pace: 'Fast', removePauses: true, removeFillers: true } });
  else if (/\b(calm|slow|relaxed|breath|gentle|podcast|documentary)\b/.test(p)) s = patchStyle(s, { cut: { pace: 'Calm' } });
  else if (/\b(steady|medium|natural)\b/.test(p)) s = patchStyle(s, { cut: { pace: 'Steady' } });
  if (/keep (the |my |all )?pauses|don.?t (cut|remove) (the |my )?pauses/.test(p)) s = patchStyle(s, { cut: { removePauses: false } });
  if (/keep (the |my )?(fillers|ums)/.test(p)) s = patchStyle(s, { cut: { removeFillers: false } });

  // Captions
  const capWord = CAPTION_WORDS.find(([re]) => re.test(p));
  if (capWord) s = patchStyle(s, { captions: captionsFromPreset(capWord[1], true) });
  if (negated(p, '(captions?|subtitles?)') || /captions? off/.test(p)) s = patchStyle(s, { captions: { enabled: false } });
  else if (/captions?|subtitles?/.test(p)) s = patchStyle(s, { captions: { enabled: true } });
  const font = FONTS.find(([re]) => re.test(p));
  if (font) s = patchStyle(s, { captions: { font: font[1] } });
  if (/\b(all caps|uppercase|capital letters)\b/.test(p)) s = patchStyle(s, { captions: { uppercase: true } });
  if (/\blowercase\b|sentence case/.test(p)) s = patchStyle(s, { captions: { uppercase: false } });
  const perLine = p.match(/\b(one|two|three|four|1|2|3|4) words?( at a time| per line)?\b/);
  if (perLine) s = patchStyle(s, { captions: { wordsPerLine: ({ one: 1, two: 2, three: 3, four: 4 } as Record<string, number>)[perLine[1]] ?? Number(perLine[1]) } });
  if (/captions? (at|on|in) the (top|upper)/.test(p)) s = patchStyle(s, { captions: { position: 18 } });
  if (/captions? (at|on|in) the (middle|centre|center)/.test(p)) s = patchStyle(s, { captions: { position: 50 } });
  if (/captions? (at|on|in) the (bottom|lower)/.test(p)) s = patchStyle(s, { captions: { position: 80 } });

  // Colours: "yellow highlight", "white text", "red accent"; a lone colour becomes the accent.
  const names = Object.keys(COLOURS).join('|');
  const colourFor = (role: string) => {
    const m = p.match(new RegExp(`\\b(${names})\\s+(?:${role})\\b`)) ?? p.match(new RegExp(`\\b(?:${role})\\s+(?:in |is |are |colou?r )?(${names})\\b`));
    return m ? COLOURS[m[1]] : undefined;
  };
  const hi = colourFor('highlights?|key ?words?|keywords|accents?|emphasis');
  const fill = colourFor('text|captions?|subtitles?|words|font');
  const lone = p.match(new RegExp(`\\b(${names})\\b`));
  if (fill) s = patchStyle(s, { captions: { fill } });
  if (hi) s = patchStyle(s, { captions: { highlight: hi, highlightMode: s.captions.highlightMode === 'none' ? 'keyword' : s.captions.highlightMode }, look: { accent: hi } });
  else if (lone && !fill && !/black and white/.test(p)) s = patchStyle(s, { captions: { highlight: COLOURS[lone[1]], highlightMode: s.captions.highlightMode === 'none' ? 'keyword' : s.captions.highlightMode }, look: { accent: COLOURS[lone[1]] } });

  // Look
  if (/black and white|b&w|monochrome|\bmono\b/.test(p)) s = patchStyle(s, { look: { grade: 'mono' } });
  else if (/cinematic|moody|film(ic)? look|dark grade/.test(p)) s = patchStyle(s, { look: { grade: 'cinematic', vignette: true } });
  else if (/vibrant|saturated|colou?rful|punchy colou?rs?|bright colou?rs?/.test(p)) s = patchStyle(s, { look: { grade: 'punchy' } });
  else if (/natural colou?rs?|no (colou?r )?grade|ungraded/.test(p)) s = patchStyle(s, { look: { grade: 'none', vignette: false } });
  if (/vignette/.test(p)) s = patchStyle(s, { look: { vignette: !negated(p, 'vignette') } });
  if (/split[- ]?screen/.test(p)) s = patchStyle(s, { look: { brollLayout: 'split' } });
  else if (/framed|picture[- ]in[- ]picture|b-?roll in a (frame|card|window)/.test(p)) s = patchStyle(s, { look: { brollLayout: 'framed' } });
  else if (/full[- ]?screen b-?roll/.test(p)) s = patchStyle(s, { look: { brollLayout: 'full' } });

  // Camera
  if (negated(p, '(zooms?|punch[- ]?ins?|camera moves?)')) s = patchStyle(s, { camera: { punchIn: false }, look: { pushIn: false, punchAlternate: false } });
  else {
    if (/zoom|punch[- ]?in/.test(p)) s = patchStyle(s, { camera: { punchIn: true }, look: { punchAlternate: true } });
    if (/slow (push|zoom)|push[- ]?in|ken burns/.test(p)) s = patchStyle(s, { look: { pushIn: true } });
    if (/jump cuts?/.test(p)) s = patchStyle(s, { look: { punchAlternate: true } });
  }

  // B-roll and graphics
  if (negated(p, '(b-?roll|cutaways?|stock)')) s = patchStyle(s, { broll: { mode: 'none' } });
  else if (/ai (scenes|images|visuals|b-?roll|video)|generated (scenes|images|visuals|b-?roll)/.test(p)) s = patchStyle(s, { broll: { mode: 'generated' } });
  else if (/b-?roll|cutaways?|stock footage/.test(p)) s = patchStyle(s, { broll: { mode: 'stock' } });
  if (/\blists?\b|numbered|bullet/.test(p)) s = patchStyle(s, { graphics: { list: !negated(p, 'lists?') } });
  if (/big word|giant word|keyword slide/.test(p)) s = patchStyle(s, { graphics: { bigWord: true } });
  if (negated(p, 'graphics')) s = patchStyle(s, { graphics: { list: false, bigWord: false } });

  // Sound
  if (negated(p, '(music|bgm|soundtrack)')) s = patchStyle(s, { sound: { music: 'none' } });
  else if (/music|bgm|soundtrack|beat/.test(p)) s = patchStyle(s, { sound: { music: /calm|chill|soft|lo-?fi|piano/.test(p) ? 'calm' : /dramatic|epic|tense|cinematic/.test(p) ? 'dramatic' : 'upbeat' } });
  if (negated(p, '(sfx|sound effects?|sound design)')) s = patchStyle(s, { sound: { sfx: 'none', design: false } });
  else {
    if (/whoosh|swoosh/.test(p)) s = patchStyle(s, { sound: { sfx: 'whoosh' } });
    else if (/\bpops?\b sound|pop sfx/.test(p)) s = patchStyle(s, { sound: { sfx: 'pop' } });
    else if (/\b(hit|boom|impact)s?\b/.test(p)) s = patchStyle(s, { sound: { sfx: 'hit' } });
    else if (/riser/.test(p)) s = patchStyle(s, { sound: { sfx: 'riser' } });
    if (/sound design|sfx|sound effects/.test(p)) s = patchStyle(s, { sound: { design: true } });
  }

  // The gallery card follows the look.
  s.card = { ...s.card, ink: s.captions.highlightMode === 'none' ? s.captions.fill : s.captions.highlight, bg: cardBgFor(s), sample: sampleWords(text) ?? s.card.sample };
  return s;
}

function cardBgFor(s: EditStyle): string {
  if (s.look.grade === 'mono') return 'linear-gradient(170deg, #4a4a4a 0%, #121212 100%)';
  if (s.look.grade === 'cinematic') return 'linear-gradient(170deg, #3a342e 0%, #15130f 100%)';
  if (s.look.grade === 'punchy') return `linear-gradient(160deg, ${s.look.accent} 0%, #1a1a1f 130%)`;
  return 'linear-gradient(170deg, #34373f 0%, #16181c 100%)';
}

function nameFromDescription(text: string): string {
  const words = text.trim().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 3);
  if (!words.length) return 'My style';
  const name = words.join(' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function sampleWords(text: string): string[] | undefined {
  const q = text.match(/["“']([^"”']{2,40})["”']/)?.[1];
  return q ? q.split(/\s+/).slice(0, 3) : undefined;
}

// ---------------------------------------------------------------------------
// A style from a reference video. The server measures what can be measured
// (how often it cuts, how long shots run, how loud and how colourful it is);
// anything a model reads off the frames arrives as a description and goes
// through the same reader as typed text.
// ---------------------------------------------------------------------------

export interface ReferenceMetrics {
  duration: number;
  width?: number;
  height?: number;
  /** Scene changes found in the video. */
  cuts: number;
  /** Mean colourfulness 0–1 (0 = black and white). */
  saturation?: number;
  /** Mean brightness 0–1. */
  brightness?: number;
  hasAudio?: boolean;
  /** What a vision model saw in the frames, in plain words (captions, colours, layout). */
  notes?: string;
}

export function paceFromCuts(cutsPerMinute: number): Pace {
  return cutsPerMinute >= 22 ? 'Fast' : cutsPerMinute >= 9 ? 'Steady' : 'Calm';
}

export function styleFromReference(m: ReferenceMetrics, base: EditStyle, id: string, name: string): EditStyle {
  const perMin = m.duration > 0 ? (m.cuts / m.duration) * 60 : 0;
  const pace = paceFromCuts(perMin);
  let s = m.notes ? styleFromDescription(m.notes, base, id) : forkStyle(base, id);
  s = patchStyle(s, {
    name,
    cut: { pace, removePauses: true, removeFillers: pace !== 'Calm' },
    // Many short shots means cutaways; a single long take means the speaker carries it.
    broll: m.notes ? {} : { mode: perMin >= 14 ? 'stock' : 'none' },
    look: m.notes ? {} : {
      punchAlternate: perMin >= 9,
      grade: m.saturation !== undefined && m.saturation < 0.06 ? 'mono' : m.brightness !== undefined && m.brightness < 0.32 ? 'cinematic' : m.saturation !== undefined && m.saturation > 0.42 ? 'punchy' : 'none',
    },
  });
  s.origin = 'reference';
  const shot = m.cuts > 0 ? m.duration / (m.cuts + 1) : m.duration;
  s.description = `Read from your reference: a cut about every ${shot < 10 ? shot.toFixed(1) : Math.round(shot)} s (${pace.toLowerCase()} pace)${m.notes ? `. ${m.notes.trim().replace(/\s+/g, ' ').slice(0, 110)}` : ''}`;
  if (m.width && m.height) {
    const r = m.width / m.height;
    s.aspects = undefined;
    s.card = { ...s.card, hue: Math.round(r * 100) % 360 };
  }
  s.card = { ...s.card, bg: cardBgFor(s) };
  return s;
}

/** Keeps a stored or model-made style inside the model: unknown values fall back to the base. */
export function sanitizeStyle(raw: unknown, base: EditStyle): EditStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<EditStyle>;
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
  const colour = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
  const str = (v: unknown, fallback: string, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
  const c = (r.captions ?? {}) as Partial<CaptionSettings>;
  const l = (r.look ?? {}) as Partial<Look>;
  const bc = base.captions;
  const preset = CAPTION_PRESETS.some((p) => p.id === c.presetId) ? (c.presetId as string) : bc.presetId;
  const fonts = ['Inter', 'Anton', 'Bebas Neue', 'Figtree', 'Instrument Serif', 'Mukta', 'Bricolage Grotesque', 'Pixelify Sans'];
  return {
    id: str(r.id, base.id, 80),
    name: str(r.name, base.name, 60),
    description: str(r.description, base.description),
    origin: pick(r.origin, ['builtin', 'custom', 'reference'] as const, 'custom'),
    basedOn: typeof r.basedOn === 'string' ? r.basedOn : base.basedOn,
    layout: pick(r.layout, ['captions', 'explainer'] as const, base.layout),
    aspects: Array.isArray(r.aspects) ? (r.aspects.filter((a) => ['9:16', '1:1', '4:5', '16:9', '4:3', '3:4'].includes(a)) as AspectRatio[]) : base.aspects,
    cut: {
      pace: pick(r.cut?.pace, ['Calm', 'Steady', 'Fast'] as const, base.cut.pace),
      removePauses: bool(r.cut?.removePauses, base.cut.removePauses),
      removeFillers: bool(r.cut?.removeFillers, base.cut.removeFillers),
    },
    captions: {
      presetId: preset,
      enabled: bool(c.enabled, bc.enabled),
      font: pick(c.font, fonts, bc.font),
      size: num(c.size, 3, 16, bc.size),
      weight: num(c.weight, 400, 900, bc.weight),
      uppercase: bool(c.uppercase, bc.uppercase),
      fill: colour(c.fill, bc.fill),
      stroke: colour(c.stroke, bc.stroke),
      strokeWidth: num(c.strokeWidth, 0, 6, bc.strokeWidth),
      highlight: colour(c.highlight, bc.highlight),
      highlightMode: pick(c.highlightMode, ['active', 'keyword', 'reveal', 'none'] as const, bc.highlightMode),
      accentFont: typeof c.accentFont === 'string' && fonts.includes(c.accentFont) ? c.accentFont : bc.accentFont,
      accentItalic: bool(c.accentItalic, bc.accentItalic ?? false) || undefined,
      layout: pick(c.layout, ['line', 'editorial', 'pixel'] as const, bc.layout ?? 'line'),
      background: colour(c.background, bc.background),
      backgroundOpacity: num(c.backgroundOpacity, 0, 1, bc.backgroundOpacity),
      wordsPerLine: Math.round(num(c.wordsPerLine, 1, 8, bc.wordsPerLine)),
      position: num(c.position, 10, 92, bc.position),
      animation: pick(c.animation, ['pop', 'slide', 'fade', 'none'] as const, bc.animation),
    },
    look: {
      grade: pick(l.grade, ['none', 'cinematic', 'mono', 'punchy'] as const, base.look.grade),
      vignette: bool(l.vignette, base.look.vignette),
      brollLayout: pick(l.brollLayout, ['full', 'split', 'framed'] as const, base.look.brollLayout),
      slideBg: pick(l.slideBg, ['paper', 'grid', 'solid', 'white'] as const, base.look.slideBg),
      accent: colour(l.accent, base.look.accent),
      pushIn: bool(l.pushIn, base.look.pushIn ?? false),
      punchAlternate: bool(l.punchAlternate, base.look.punchAlternate ?? false),
      introSettle: bool(l.introSettle, base.look.introSettle ?? false),
      brollGrade: l.brollGrade ? pick(l.brollGrade, ['none', 'cinematic', 'mono', 'punchy'] as const, 'none') : base.look.brollGrade,
    },
    camera: { punchIn: bool(r.camera?.punchIn, base.camera.punchIn) },
    broll: { mode: pick(r.broll?.mode, ['none', 'stock', 'generated'] as const, base.broll.mode) },
    graphics: { list: bool(r.graphics?.list, base.graphics.list), bigWord: bool(r.graphics?.bigWord, base.graphics.bigWord) },
    sound: {
      design: bool(r.sound?.design, base.sound.design),
      sfx: pick(r.sound?.sfx, ['none', 'whoosh', 'pop', 'hit', 'riser'] as const, base.sound.sfx),
      music: pick(r.sound?.music, ['none', 'calm', 'upbeat', 'dramatic'] as const, base.sound.music),
    },
    card: {
      bg: str(r.card?.bg, base.card.bg, 160),
      ink: colour(r.card?.ink, base.card.ink.startsWith('#') && base.card.ink.length === 7 ? base.card.ink : '#FFFFFF'),
      sample: Array.isArray(r.card?.sample) && r.card.sample.length ? r.card.sample.slice(0, 3).map((x) => String(x).slice(0, 24)) : base.card.sample,
      hue: num(r.card?.hue, 0, 360, base.card.hue),
      previewVideo: typeof r.card?.previewVideo === 'string' && r.card.previewVideo.startsWith('/templates/') ? r.card.previewVideo : undefined,
    },
  };
}
