import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { CAPTION_PRESETS, captionsFromPreset } from '@shared/sample';
import { BUILTIN_STYLES, findStyle, patchStyle, sanitizeStyle, styleFromDescription, styleFromReference, type EditStyle, type ReferenceMetrics } from '@shared/style';
import { colourStats, probe, sampleFrames, sceneCuts } from './ffmpeg';
import { enqueue } from './jobs';
import { mediaPath, newId, readMeta } from './storage';

// Server-only. The model id lives in env and never reaches the browser or the response body.
const model = () => process.env.DIRECTOR_MODEL || 'claude-opus-5-5';
const aiOn = () => !!process.env.ANTHROPIC_API_KEY;

const SYSTEM = `You set up editing styles inside a short-form video editing app. A style is a fixed set of settings; you fill them in with the propose_style tool.
- Only use the listed values. Colours are 6-digit hex.
- captions.presetId picks a starting look; set other caption fields only where the request or the frames differ from that preset.
  Presets: ${CAPTION_PRESETS.map((p) => `${p.id} (${p.note})`).join('; ')}.
- cut.pace: Fast = every pause out, tight jump cuts; Steady = natural; Calm = lets the speaker breathe.
- look.grade: none, cinematic (dark, desaturated), mono (black and white), punchy (saturated).
- look.brollLayout: full (covers the speaker), split (stacked with the speaker), framed (a card over the speaker).
- broll.mode: none, stock (licensed footage matched to the script) or generated (AI-made scenes).
- name: 2–3 words. description: one plain sentence a creator would recognise. Never mention models, tools or settings names.
When you are shown frames from a reference video, read the style off what is visible: caption font weight, case, colours, where the text sits, how many words show at once, the colour grade, and whether the speaker or cutaways fill the frame. Do not describe or identify any person.`;

const hex = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' } as const;
const schema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    cut: { type: 'object', properties: { pace: { type: 'string', enum: ['Calm', 'Steady', 'Fast'] }, removePauses: { type: 'boolean' }, removeFillers: { type: 'boolean' } } },
    captions: {
      type: 'object',
      properties: {
        presetId: { type: 'string', enum: CAPTION_PRESETS.map((p) => p.id) },
        enabled: { type: 'boolean' },
        font: { type: 'string', enum: ['Inter', 'Anton', 'Bebas Neue', 'Figtree', 'Instrument Serif', 'Mukta', 'Bricolage Grotesque', 'Pixelify Sans'] },
        size: { type: 'number', description: 'Percent of frame width, 3–16.' },
        weight: { type: 'number' },
        uppercase: { type: 'boolean' },
        fill: hex, stroke: hex, strokeWidth: { type: 'number' }, highlight: hex,
        highlightMode: { type: 'string', enum: ['active', 'keyword', 'reveal', 'none'] },
        background: hex, backgroundOpacity: { type: 'number' },
        wordsPerLine: { type: 'number' },
        position: { type: 'number', description: 'Percent from the top of the frame, 10–92.' },
        animation: { type: 'string', enum: ['pop', 'slide', 'fade', 'none'] },
      },
    },
    look: {
      type: 'object',
      properties: {
        grade: { type: 'string', enum: ['none', 'cinematic', 'mono', 'punchy'] },
        vignette: { type: 'boolean' },
        brollLayout: { type: 'string', enum: ['full', 'split', 'framed'] },
        accent: hex,
        pushIn: { type: 'boolean' },
        punchAlternate: { type: 'boolean' },
      },
    },
    camera: { type: 'object', properties: { punchIn: { type: 'boolean' } } },
    broll: { type: 'object', properties: { mode: { type: 'string', enum: ['none', 'stock', 'generated'] } } },
    graphics: { type: 'object', properties: { list: { type: 'boolean' }, bigWord: { type: 'boolean' } } },
    sound: { type: 'object', properties: { design: { type: 'boolean' }, sfx: { type: 'string', enum: ['none', 'whoosh', 'pop', 'hit', 'riser'] }, music: { type: 'string', enum: ['none', 'calm', 'upbeat', 'dramatic'] } } },
  },
  required: ['name', 'description'],
} as const;

type Raw = Partial<EditStyle> & { captions?: Partial<EditStyle['captions']> };

/** Turns the model's answer into a full, valid style: its preset first, then its own overrides, gaps from the base. */
function finish(raw: Raw, base: EditStyle, id: string, origin: EditStyle['origin']): EditStyle {
  const presetId = raw.captions?.presetId;
  const start = presetId && CAPTION_PRESETS.some((p) => p.id === presetId) ? patchStyle(base, { captions: captionsFromPreset(presetId, true) }) : base;
  const style = sanitizeStyle({ ...raw, id, origin, card: undefined }, { ...start, id, layout: 'captions', aspects: undefined });
  return {
    ...style, id, origin, layout: 'captions', aspects: undefined, basedOn: base.origin === 'builtin' ? base.id : base.basedOn,
    card: { ...base.card, previewVideo: undefined, ink: style.captions.highlightMode === 'none' ? style.captions.fill : style.captions.highlight },
  };
}

async function askModel(content: Anthropic.Messages.ContentBlockParam[]): Promise<Raw> {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  const msg = await client.messages.create({
    model: model(),
    max_tokens: 1500,
    system: SYSTEM,
    tools: [{ name: 'propose_style', description: 'Submit the editing style.', input_schema: schema as unknown as Anthropic.Messages.Tool.InputSchema }],
    tool_choice: { type: 'tool', name: 'propose_style' },
    messages: [{ role: 'user', content }],
  });
  const block = msg.content.find((b) => b.type === 'tool_use');
  if (!block || block.type !== 'tool_use') throw new Error('no style');
  return block.input as Raw;
}

/** A style from the creator's own words. Uses the AI director when it is configured, the built-in reader otherwise. */
export async function describeStyle(description: string, baseId?: string): Promise<EditStyle> {
  const base = findStyle(BUILTIN_STYLES, baseId);
  const id = newId('style');
  if (aiOn()) {
    try {
      const raw = await askModel([{ type: 'text', text: JSON.stringify({ request: description, startFrom: { name: base.name, cut: base.cut, captions: base.captions, look: base.look, broll: base.broll, sound: base.sound } }) }]);
      return finish(raw, base, id, 'custom');
    } catch (err) {
      console.error('[style]', err);
    }
  }
  return styleFromDescription(description, base, id);
}

/** What a model can see in the reference frames, or null without a key (or if it fails). */
async function readFrames(src: string, duration: number, metrics: ReferenceMetrics, base: EditStyle): Promise<Raw | null> {
  if (!aiOn()) return null;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cutroom-ref-'));
  try {
    const files = (await sampleFrames(src, dir, duration)).filter((f) => existsSync(f));
    if (!files.length) return null;
    const images = await Promise.all(files.map(async (f): Promise<Anthropic.Messages.ContentBlockParam> => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: (await readFile(f)).toString('base64') } })));
    return await askModel([
      ...images,
      { type: 'text', text: JSON.stringify({ request: 'Set up a style that matches this reference video. These frames are evenly spaced through it.', measured: { seconds: Math.round(metrics.duration), cuts: metrics.cuts, cutsPerMinute: Math.round((metrics.cuts / Math.max(1, metrics.duration)) * 60) }, startFrom: { name: base.name, captions: base.captions, look: base.look } }) },
    ]);
  } catch (err) {
    console.error('[style frames]', err);
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export interface ReferenceResult { style: EditStyle; metrics: ReferenceMetrics; /** Whether the frames were read (captions, colours), or only pace and grade were measured. */ read: 'frames' | 'measured' }

/** A style from an uploaded reference video: measure the cutting and the colour, then read the look off its frames. */
export async function startReferenceStyle(mediaId: string, name: string, baseId?: string) {
  const meta = await readMeta(mediaId);
  if (!meta) throw new Error('not found');
  return enqueue<ReferenceResult>('analyze', ['Reading the video', 'Counting the cuts', 'Reading the look'], async (ctx) => {
    const src = mediaPath(mediaId, 'original', meta.ext);
    const base = findStyle(BUILTIN_STYLES, baseId);
    ctx.step(0);
    const p = await probe(src);
    if (!p.hasVideo) throw new Error('That file has no picture. Upload a video to read a style from.');
    ctx.step(1);
    const cuts = await sceneCuts(src, p.duration, ctx.progress);
    ctx.step(2);
    const colour = await colourStats(src).catch(() => ({}));
    const metrics: ReferenceMetrics = { duration: p.duration, width: p.width, height: p.height, cuts: cuts.length, hasAudio: p.hasAudio, ...colour };
    const id = newId('style');
    const label = name.trim().slice(0, 60) || meta.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Reference style';
    const raw = await readFrames(src, p.duration, metrics, base);
    if (raw) {
      // The model reads the look; the measured cutting decides the pace.
      const seen = finish(raw, base, id, 'reference');
      const measured = styleFromReference(metrics, seen, id, label);
      return { style: { ...measured, captions: seen.captions, look: { ...seen.look, punchAlternate: measured.look.punchAlternate || seen.look.punchAlternate }, broll: seen.broll, description: `${measured.description}. ${seen.description}`.slice(0, 200) }, metrics, read: 'frames' as const };
    }
    return { style: styleFromReference(metrics, base, id, label), metrics, read: 'measured' as const };
  });
}
