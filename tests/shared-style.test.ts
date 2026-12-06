import assert from 'node:assert/strict';
import test from 'node:test';
import { baseTimeline, cutInStyle } from '../shared/src/autoEdit';
import { TRACK_IDS, timelineDuration } from '../shared/src/ops';
import { buildTranscript, TEMPLATES } from '../shared/src/sample';
import { BUILTIN_STYLES, findStyle, forkStyle, needsRecut, patchStyle, pausesToCut, recipeOf, sanitizeStyle, styleFromDescription, styleFromReference } from '../shared/src/style';
import type { Asset } from '../shared/src/types';

const house = findStyle(BUILTIN_STYLES);
const aroll: Asset = { id: 'a1', name: 'Take', kind: 'aroll', origin: 'upload', duration: 40, hue: 0 };
const uncut = () => {
  const { words, pauses, duration } = buildTranscript();
  return { clips: baseTimeline(aroll, pauses, duration, words), words, pauses, duration };
};

test('every template becomes a style whose recipe asks for what the template asked for', () => {
  assert.equal(BUILTIN_STYLES.length, TEMPLATES.length);
  for (const t of TEMPLATES) {
    const s = findStyle(BUILTIN_STYLES, t.id);
    const recipe = recipeOf(s);
    for (const ask of ['pauses', 'filler', 'b-roll', 'zoom', 'big word', 'sound design', 'story scenes']) {
      if (t.layout === 'explainer' && !['pauses', 'filler'].includes(ask)) continue;
      assert.equal(recipe.includes(ask), t.firstPass.includes(ask), `${t.id}: ${ask}`);
    }
    assert.equal(/music/.test(recipe), /music/.test(t.firstPass), `${t.id}: music`);
  }
});

test('pace decides which pauses survive the cut', () => {
  const { clips, words, pauses } = uncut();
  const cut = (pace: 'Calm' | 'Fast') => cutInStyle({ clips, words, pauses, assets: [aroll], style: patchStyle(house, { cut: { pace } }), aspect: '9:16', changeSetId: 'cs' });
  const fast = cut('Fast');
  const calm = cut('Calm');
  assert.equal(fast.pauses.length, 0, 'a fast cut removes every pause');
  assert.ok(calm.pauses.length > 0, 'a calm cut keeps the short breaths');
  assert.ok(timelineDuration(calm.clips) > timelineDuration(fast.clips));
  assert.ok(pausesToCut(patchStyle(house, { cut: { pace: 'Calm' } }), pauses).every((p) => p.d > 0.8));
});

test('a style with cutting switched off leaves the take whole', () => {
  const { clips, words, pauses, duration } = uncut();
  const style = patchStyle(house, { cut: { removePauses: false, removeFillers: false }, sound: { design: false, sfx: 'none', music: 'none' }, captions: { enabled: false } });
  const out = cutInStyle({ clips, words, pauses, assets: [aroll], style, aspect: '9:16', changeSetId: 'cs' });
  assert.equal(out.words.length, words.length);
  assert.ok(Math.abs(timelineDuration(out.clips) - duration) < 0.01);
  assert.equal(out.captions.enabled, false);
});

test('the cut places what the style asks for', () => {
  const { clips, words, pauses } = uncut();
  const style = patchStyle(house, { broll: { mode: 'stock' }, sound: { design: false, sfx: 'hit', music: 'calm' } });
  const out = cutInStyle({ clips, words, pauses, assets: [aroll], style, aspect: '9:16', changeSetId: 'cs' });
  assert.ok(out.clips.some((c) => c.trackId === TRACK_IDS.broll));
  assert.ok(out.clips.some((c) => c.trackId === TRACK_IDS.music && /Calm/.test(c.label)));
  assert.ok(out.clips.filter((c) => c.trackId === TRACK_IDS.sfx).every((c) => c.label === 'Hit'));
  assert.deepEqual(out.look, style.look);
  assert.equal(out.captions.presetId, style.captions.presetId);
});

test('a description becomes a style', () => {
  const s = styleFromDescription('Fast cuts, karaoke captions with green highlights, black and white, no music, whoosh on every cut, no b-roll', house, 's1');
  assert.equal(s.origin, 'custom');
  assert.equal(s.cut.pace, 'Fast');
  assert.equal(s.captions.presetId, 'karaoke');
  assert.equal(s.captions.highlight, '#3DDC58');
  assert.equal(s.look.grade, 'mono');
  assert.equal(s.sound.music, 'none');
  assert.equal(s.sound.sfx, 'whoosh');
  assert.equal(s.broll.mode, 'none');

  const calm = styleFromDescription('calm podcast feel, no captions, cinematic, slow push in, chill music', house, 's2');
  assert.equal(calm.cut.pace, 'Calm');
  assert.equal(calm.captions.enabled, false);
  assert.equal(calm.look.grade, 'cinematic');
  assert.equal(calm.look.pushIn, true);
  assert.equal(calm.sound.music, 'calm');
});

test('a reference video sets the pace from how often it cuts', () => {
  const quick = styleFromReference({ duration: 30, cuts: 20 }, house, 'r1', 'Reel');
  const slow = styleFromReference({ duration: 60, cuts: 3, saturation: 0.01 }, house, 'r2', 'Podcast');
  assert.equal(quick.cut.pace, 'Fast');
  assert.equal(quick.origin, 'reference');
  assert.equal(slow.cut.pace, 'Calm');
  assert.equal(slow.look.grade, 'mono');
});

test('stored styles are repaired, never trusted', () => {
  const s = sanitizeStyle({ id: 'x', name: 'Mine', cut: { pace: 'Ludicrous' }, captions: { size: 400, fill: 'red', font: 'Comic Sans' }, look: { grade: 'sepia' }, sound: { music: 'jazz' } }, house);
  assert.equal(s.cut.pace, house.cut.pace);
  assert.equal(s.captions.size, 16);
  assert.equal(s.captions.fill, house.captions.fill);
  assert.equal(s.captions.font, house.captions.font);
  assert.equal(s.look.grade, house.look.grade);
  assert.equal(s.sound.music, house.sound.music);
  assert.equal(s.name, 'Mine');
});

test('only cut settings call for a re-cut', () => {
  const mine = forkStyle(house, 'm1');
  assert.equal(needsRecut(mine, patchStyle(mine, { captions: { size: 9 }, look: { grade: 'mono' } })), false);
  assert.equal(needsRecut(mine, patchStyle(mine, { cut: { pace: 'Calm' } })), true);
  assert.equal(needsRecut(mine, patchStyle(mine, { sound: { music: 'dramatic' } })), true);
});
