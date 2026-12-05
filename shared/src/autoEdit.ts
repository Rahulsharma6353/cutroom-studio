import { planEdit } from './director-mock';
import { applyOps, TRACK_IDS, timelineDuration, validateOps } from './ops';
import { captionsFromPreset, TEMPLATES } from './sample';
import { explainerBroll, explainerLayers } from './explainer';
import { ratioOf } from './frame/Thumb';
import { pausesToCut, recipeOf, type EditStyle } from './style';
import type { AspectRatio, Asset, CaptionSettings, Clip, Job, Look, Pause, Template, Word } from './types';
import { uid } from './util';

/** One A-roll clip per sentence (split at the middle of each pause), so the first cut already reads as an edit. */
export function baseTimeline(aroll: Asset, pauses: Pause[], dur: number, words: Word[] = []): Clip[] {
  const clips: Clip[] = [];
  let start = 0;
  const cuts = pauses.map((p) => p.t + p.d / 2);
  // Takes without pauses still get a cut at each sentence end, for jump cuts and alternate punch-ins.
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (!next || !/[.!?]$/.test(w.w)) return;
    const at = (w.t + w.d + next.t) / 2;
    if (!cuts.some((c) => Math.abs(c - at) < 0.4)) cuts.push(at);
  });
  const bounds = [...cuts.sort((a, b) => a - b).filter((b) => b > 0.05 && b < dur - 0.05), dur];
  bounds.forEach((end) => {
    clips.push({ id: uid('c'), trackId: TRACK_IDS.aroll, assetId: aroll.id, label: aroll.name, start, duration: end - start, in: start, status: 'ready', hue: aroll.hue });
    start = end;
  });
  return clips;
}

export interface FirstCut {
  clips: Clip[];
  words: Word[];
  pauses: Pause[];
  captions: CaptionSettings;
  look: Look;
  assets: Asset[];
  summary: string;
  duration: number;
}

/**
 * The template's first cut, usable in the browser and on the server.
 * `request` overrides the template's own first-pass recipe.
 */
export function firstCut(opts: { aroll: Asset; words: Word[]; pauses: Pause[]; duration: number; aspect: AspectRatio; template: Template | string; request?: string }): FirstCut {
  const template = typeof opts.template === 'string' ? TEMPLATES.find((t) => t.id === opts.template) ?? TEMPLATES[0] : opts.template;
  const clips = baseTimeline(opts.aroll, opts.pauses, opts.duration, opts.words);
  const before = { clips, words: opts.words, pauses: opts.pauses, captions: captionsFromPreset(template.captionPreset, true) };
  const plan = planEdit({ prompt: opts.request ?? template.firstPass, selection: null, duration: opts.duration, context: { words: opts.words, pauses: opts.pauses, clips, aspect: opts.aspect } });
  const out = applyOps(before, validateOps(plan.ops, null, opts.duration), uid('cs'));
  return {
    clips: out.clips, words: out.words, pauses: out.pauses,
    captions: { ...captionsFromPreset(template.captionPreset, true) },
    look: template.look,
    assets: out.assets,
    summary: plan.summary,
    duration: timelineDuration(out.clips),
  };
}

export interface StyledCut {
  clips: Clip[];
  words: Word[];
  pauses: Pause[];
  captions: CaptionSettings;
  look: Look;
  /** Assets and jobs the cut created (stock searches, music picks, generated scenes). */
  assets: Asset[];
  jobs: Job[];
  summary: string;
}

/**
 * Cuts an uncut timeline (A-roll clips, the full transcript, every pause) in an editing style.
 * Used for the first cut and again whenever the creator re-cuts in a changed or different style.
 * `brief` carries the creator's own asks ("keep it under 45 seconds") alongside the style.
 */
export function cutInStyle(opts: { clips: Clip[]; words: Word[]; pauses: Pause[]; assets: Asset[]; style: EditStyle; aspect: AspectRatio; brief?: string; changeSetId: string }): StyledCut {
  const { style, changeSetId } = opts;
  const dur = Math.max(1, timelineDuration(opts.clips));
  const prompt = [recipeOf(style), opts.brief].filter(Boolean).join('. ');
  const before = { clips: opts.clips, words: opts.words, pauses: opts.pauses, captions: style.captions };
  const plan = planEdit({ prompt, selection: null, duration: dur, context: { words: opts.words, pauses: pausesToCut(style, opts.pauses), clips: opts.clips, aspect: opts.aspect } });
  const out = applyOps(before, validateOps(plan.ops, null, dur), changeSetId);
  let clips = out.clips;
  let summary = plan.summary || 'Kept the take as it is';
  // The brief can still switch captions off ("captions off"); otherwise the style decides.
  let captions: CaptionSettings = { ...style.captions, enabled: style.captions.enabled && out.captions.enabled !== false };

  if (style.layout === 'explainer') {
    // Explainer: B-roll on the beats, then every line, label stack, the look and the plate as their own clips.
    const assetsNow = [...opts.assets, ...out.assets];
    const broll = explainerBroll({ clips, words: out.words, assets: assetsNow }).map((c) => ({ ...c, changeSetId }));
    const withBroll = [...clips, ...broll];
    const layers = explainerLayers({ clips: withBroll, words: out.words, assets: assetsNow, ratio: ratioOf(opts.aspect) }).map((c) => ({ ...c, changeSetId }));
    clips = [...withBroll, ...layers];
    captions = { ...captions, enabled: false };
    const n = (id: string) => layers.filter((c) => c.trackId === id).length;
    const labels = n(TRACK_IDS.labels);
    summary = `${summary.replace(/\.$/, '')}, laid out ${n(TRACK_IDS.setup) + n(TRACK_IDS.key)} text lines as separate setup and key layers${labels ? `, ${labels} label stack${labels > 1 ? 's' : ''}` : ''}${broll.length ? `, cut in ${broll.length} B-roll shot${broll.length > 1 ? 's' : ''}` : ''}, and added the paper background and film grain`;
  }
  return { clips, words: out.words, pauses: out.pauses, captions, look: style.look, assets: out.assets, jobs: out.jobs, summary };
}
