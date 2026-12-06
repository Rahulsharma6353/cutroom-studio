import assert from 'node:assert/strict';
import test from 'node:test';
import { motionHtml } from '../backend/src/lib/motion';
import { cleanWant } from '../backend/src/lib/sound';
import { ENGINES } from '../shared/src/engines';
import { MOTION_TEMPLATES } from '../shared/src/motion';

test('every motion template builds a page at the asked shape', () => {
  for (const t of MOTION_TEMPLATES) {
    const { html, width, height, duration } = motionHtml({ template: t.id, text: 'Hello', sub: 'world', aspect: '16:9' });
    assert.deepEqual([width, height], [1920, 1080], t.id);
    assert.equal(duration, t.duration);
    assert.match(html, /data-composition-id="main"/);
    assert.match(html, /background:transparent/);
    assert.ok(!/https?:\/\//.test(html), `${t.id}: the page loads nothing from the network`);
  }
});

test('the creator’s words are only ever text on the page', () => {
  const { html } = motionHtml({ template: 'hero', text: '<script>alert(1)</script>', sub: '"><img src=x onerror=1>', color: 'red;}body{display:none', aspect: '9:16' });
  assert.ok(!html.includes('<script>alert'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('display:none'), 'a bad colour falls back to the default');
  assert.throws(() => motionHtml({ template: 'hero', text: '   ', aspect: '9:16' }));
  assert.throws(() => motionHtml({ template: 'nope' as never, text: 'x', aspect: '9:16' }));
});

test('counters keep the sign, the unit and Indian grouping', () => {
  const { html } = motionHtml({ template: 'counter', text: '₹50,00,000', aspect: '9:16' });
  assert.match(html, />₹0</, 'starts at zero with the sign');
  assert.match(html, />₹50,00,000</, 'ends on the exact value, grouped the Indian way');
  assert.ok((html.match(/class="v"/g) ?? []).length > 20, 'one value per frame');
  assert.ok(!html.includes('onUpdate'), 'the count never rewrites text while rendering');
  const pct = motionHtml({ template: 'counter', text: '72.5%', aspect: '9:16' }).html;
  assert.match(pct, />72\.5%</);
  assert.match(pct, />0\.0%</);
  assert.match(motionHtml({ template: 'counter', text: '1,250,000 views', aspect: '9:16' }).html, />1,250,000 views</);
});

test('a sound request is reduced to plain words', () => {
  assert.equal(cleanWant('  soft   whoosh '), 'soft whoosh');
  assert.equal(cleanWant('--help'), 'help');
  assert.equal(cleanWant('$(rm -rf /); `id`'), 'rm -rf id');
  assert.equal(cleanWant(42), '');
  assert.ok(cleanWant('x'.repeat(500)).length <= 120);
});

test('every engine on the list names its repository and licence', () => {
  for (const e of ENGINES) { assert.ok(e.repo.length > 3, e.id); assert.ok(e.licence.length > 2, e.id); }
});
