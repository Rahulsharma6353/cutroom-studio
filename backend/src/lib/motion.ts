import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { findMotion, type MotionRequest } from '@shared/motion';
import { probe } from './ffmpeg';
import { enqueue } from './jobs';
import { ASSETS, BACKEND_ROOT } from './paths';
import { saveFile } from './storage';

// Motion graphics, rendered by HyperFrames: each template is a small HTML page animated with
// GSAP, captured frame by frame in headless Chrome and encoded as WebM with transparency.
// The pages are written here from fixed templates; the creator's words are only ever inserted
// as escaped text, and the page loads nothing from the network.

const require = createRequire(path.join(BACKEND_ROOT, 'package.json'));
function hyperframesBin(): string {
  const pkg = require.resolve('hyperframes/package.json');
  const bin = (JSON.parse(require('node:fs').readFileSync(pkg, 'utf8')) as { bin: Record<string, string> }).bin.hyperframes;
  return path.join(path.dirname(pkg), bin);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const SIZES: Record<string, [number, number]> = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350], '4:3': [1440, 1080], '3:4': [1080, 1440] };

/** The size that makes `text` fill about `share` of the width, within limits. */
const fit = (text: string, width: number, share: number, max: number, min: number) => Math.round(Math.max(min, Math.min(max, (width * share) / Math.max(3, text.length) / 0.56)));

/** A number inside text: "₹50,00,000" → prefix ₹, value 5000000, Indian grouping kept. */
function parseNumber(text: string) {
  const m = text.match(/^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/s);
  if (!m) return null;
  const raw = m[2];
  const value = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
  const indian = /^\d{1,2}(,\d{2})+,\d{3}$/.test(raw.split('.')[0]);
  return { prefix: m[1], suffix: m[3], value, decimals, grouped: raw.includes(','), indian };
}

export function motionHtml(req: MotionRequest): { html: string; width: number; height: number; duration: number } {
  const tpl = findMotion(req.template);
  if (!tpl) throw new Error('Unknown motion graphic.');
  const [W, H] = SIZES[req.aspect] ?? SIZES['9:16'];
  const D = Math.min(10, Math.max(1, req.duration ?? tpl.duration));
  const accent = /^#[0-9a-f]{6}$/i.test(req.color ?? '') ? req.color! : '#8f73ff';
  const text = req.text.trim().slice(0, 60);
  const sub = (req.sub ?? '').trim().slice(0, 80);
  if (!text) throw new Error(`Enter the ${tpl.textLabel.toLowerCase()}.`);
  const u = Math.min(W, H) / 100; // one unit: 1% of the short side
  const out = D - 0.22;
  let body = '';
  let css = '';
  let js = '';

  if (tpl.id === 'hero') {
    const size = fit(text, W, 0.84, 30 * u, 9 * u);
    const words = sub ? sub.split(/\s+/) : [];
    css = `#stage{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${2.4 * u}px;text-align:center}
#hero{font-size:${size}px;font-weight:900;letter-spacing:-0.045em;line-height:0.95;text-transform:lowercase;color:#fff;text-shadow:0 ${0.6 * u}px ${3 * u}px rgba(0,0,0,.45)}
#sub{font-size:${Math.round(4.2 * u)}px;font-weight:700;color:#fff;max-width:${W * 0.84}px;text-shadow:0 ${0.4 * u}px ${2 * u}px rgba(0,0,0,.5)}
#sub span{display:inline-block;opacity:0;margin:0 .14em}#sub span.k{color:${accent}}`;
    body = `<div id="hero">${esc(text)}</div>${words.length ? `<div id="sub">${words.map((w, i) => `<span${i === words.length - 1 ? ' class="k"' : ''}>${esc(w)}</span>`).join('')}</div>` : ''}`;
    js = `tl.fromTo("#hero",{opacity:0,scale:.9},{opacity:1,scale:1,duration:.1,ease:"power3.out"},.05);
tl.to("#hero",{scale:1.07,duration:${(out - 0.15).toFixed(2)},ease:"none"},.15);
${words.map((_, i) => `tl.to("#sub span:nth-child(${i + 1})",{opacity:1,duration:.06},${(0.35 + i * 0.11).toFixed(2)});`).join('\n')}`;
  } else if (tpl.id === 'counter') {
    const n = parseNumber(text);
    const size = fit(text, W, 0.8, 26 * u, 9 * u);
    css = `#stage{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${1.6 * u}px;text-align:center}
#num{font-size:${size}px;font-weight:900;letter-spacing:-0.04em;color:${accent};font-variant-numeric:tabular-nums;text-shadow:0 ${0.6 * u}px ${3 * u}px rgba(0,0,0,.45)}
#lab{font-size:${Math.round(4.4 * u)}px;font-weight:700;color:#fff;opacity:0;text-shadow:0 ${0.4 * u}px ${2 * u}px rgba(0,0,0,.5)}`;
    // The count is drawn ahead of time, one value per frame, and the timeline only switches which
    // one shows. (Changing the text from the animation itself makes the frame capture stall.)
    const frames = n ? Math.max(2, Math.round(Math.min(1.6, out * 0.6) * 30)) : 1;
    const fmt = (v: number) => {
      if (!n) return text;
      const fixed = v.toFixed(n.decimals);
      if (!n.grouped) return fixed;
      const [a, b] = fixed.split('.');
      const g = n.indian ? a.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,') : a.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return b ? `${g}.${b}` : g;
    };
    const values = Array.from({ length: frames }, (_, k) => {
      const p = frames === 1 ? 1 : k / (frames - 1);
      return n ? `${n.prefix}${fmt(n.value * (1 - (1 - p) ** 2))}${n.suffix}` : text;
    });
    css += `\n#num{position:relative}#num span{position:absolute;left:50%;top:0;transform:translateX(-50%);white-space:nowrap;opacity:0}#num span.sz{position:static;transform:none;visibility:hidden;opacity:1}`;
    body = `<div id="num"><span class="sz">${esc(values[values.length - 1])}</span>${values.map((v, k) => `<span class="v" style="opacity:${k === 0 ? 1 : 0}">${esc(v)}</span>`).join('')}</div>${sub ? `<div id="lab">${esc(sub)}</div>` : ''}`;
    js = `tl.fromTo("#num",{opacity:0,scale:.92},{opacity:1,scale:1,duration:.12,ease:"power3.out"},.05);
${values.slice(1).map((_, k) => `tl.set("#num .v:nth-of-type(${k + 2})",{opacity:0},${(0.12 + (k + 1) / 30).toFixed(3)});tl.set("#num .v:nth-of-type(${k + 3})",{opacity:1},${(0.12 + (k + 1) / 30).toFixed(3)});`).join('\n')}
${sub ? `tl.to("#lab",{opacity:1,duration:.18,ease:"power2.out"},.5);` : ''}`;
  } else if (tpl.id === 'title') {
    const longest = text.length >= sub.length ? text : sub;
    const size = fit(longest, W, 0.82, 15 * u, 6 * u);
    css = `#stage{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.ln{font-size:${size}px;font-weight:900;letter-spacing:-0.035em;line-height:1.04;color:#fff;overflow:hidden;text-shadow:0 ${0.5 * u}px ${3 * u}px rgba(0,0,0,.45)}
.ln i{display:block;font-style:normal;transform:translateY(105%)}#l2 i{color:${accent}}
#bar{width:${Math.round(W * 0.34)}px;height:${Math.round(1.1 * u)}px;margin-top:${2.2 * u}px;border-radius:99px;background:${accent};transform-origin:left center;transform:scaleX(0)}`;
    body = `<div class="ln" id="l1"><i>${esc(text)}</i></div>${sub ? `<div class="ln" id="l2"><i>${esc(sub)}</i></div>` : ''}<div id="bar"></div>`;
    js = `tl.to("#l1 i",{y:"0%",duration:.32,ease:"power4.out"},.05);
${sub ? `tl.to("#l2 i",{y:"0%",duration:.32,ease:"power4.out"},.17);` : ''}
tl.to("#bar",{scaleX:1,duration:.4,ease:"power3.inOut"},.3);`;
  } else {
    const size = fit(text, W, 0.6, 7 * u, 4.2 * u);
    css = `#stage{display:flex;align-items:flex-end;justify-content:flex-start;padding:0 ${7 * u}px ${Math.round(H * 0.16)}px}
#lt{display:flex;align-items:stretch;gap:${1.8 * u}px;transform:translateX(-${8 * u}px);opacity:0}
#lt b{width:${0.9 * u}px;border-radius:99px;background:${accent}}
#lt div{padding:${1.4 * u}px ${2.6 * u}px;border-radius:${1.6 * u}px;background:rgba(12,12,18,.78)}
#nm{font-size:${size}px;font-weight:800;letter-spacing:-0.02em;color:#fff;line-height:1.1}
#rl{font-size:${Math.round(size * 0.56)}px;font-weight:600;color:rgba(255,255,255,.72);margin-top:${0.4 * u}px}`;
    body = `<div id="lt"><b></b><div><div id="nm">${esc(text)}</div>${sub ? `<div id="rl">${esc(sub)}</div>` : ''}</div></div>`;
    js = `tl.to("#lt",{x:0,opacity:1,duration:.34,ease:"power3.out"},.08);`;
  }

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<script src="./gsap.min.js"></script>
<style>
@font-face{font-family:"Inter";src:url("./Inter.ttf");font-weight:100 900}
@font-face{font-family:"Mukta";src:url("./Mukta.woff2");font-weight:100 900;unicode-range:U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:transparent}
#stage{width:100%;height:100%;font-family:"Inter","Mukta",sans-serif}
${css}
</style>
</head>
<body>
<div id="stage" data-composition-id="main" data-start="0" data-duration="${D}" data-width="${W}" data-height="${H}">
${body}
</div>
<script>
const tl = gsap.timeline({ paused: true });
${js}
tl.to("#stage",{opacity:0,duration:.2,ease:"power1.in"},${out.toFixed(2)});
tl.set({}, {}, ${D});
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`;
  return { html, width: W, height: H, duration: D };
}

export interface MotionResult { id: string; url: string; name: string; duration: number; width: number; height: number }

/** Render one motion graphic to a transparent clip and store it as media. */
/** A run with no progress for this long is stopped and tried again. */
const QUIET_MS = 45000;
const ATTEMPTS = 4;

// One render at a time: each one drives a headless Chrome, and several at once starve each other.
let line: Promise<unknown> = Promise.resolve();
const inLine = <T>(work: () => Promise<T>): Promise<T> => {
  const next = line.then(work, work);
  line = next.catch(() => {});
  return next;
};

export function startMotion(req: MotionRequest) {
  const { html, width, height, duration } = motionHtml(req); // validates before a job is queued
  const tpl = findMotion(req.template)!;
  return enqueue<MotionResult>('render', ['Building the graphic', 'Rendering frames', 'Saving the clip'], (ctx) => inLine(async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cutroom-motion-'));
    try {
      ctx.step(0);
      await writeFile(path.join(dir, 'index.html'), html);
      await copyFile(require.resolve('gsap/dist/gsap.min.js'), path.join(dir, 'gsap.min.js'));
      await copyFile(path.join(ASSETS, 'fonts/inter/Inter-Variable.ttf'), path.join(dir, 'Inter.ttf'));
      // Hindi (Devanagari) and the rupee sign come from Mukta; without a font for them the render stalls.
      await copyFile(require.resolve('@fontsource/mukta/files/mukta-devanagari-800-normal.woff2'), path.join(dir, 'Mukta.woff2'));
      ctx.step(1);
      const outFile = path.join(dir, 'out.webm');
      // The frame capture can stall on a busy or GPU-less machine. A watchdog stops a run that goes
      // quiet (with its browser, which runs in the same process group) and the render is tried again.
      const once = () => new Promise<'done' | 'stalled'>((resolve, reject) => {
        const p = spawn(process.execPath, [hyperframesBin(), 'render', dir, '--format', 'webm', '-o', outFile, '--fps', '30', '--workers', '1'], {
          cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
          env: { ...process.env, DO_NOT_TRACK: '1', HYPERFRAMES_SKIP_SKILLS: '1', ...(process.env.REMOTION_BROWSER ? { PUPPETEER_EXECUTABLE_PATH: process.env.REMOTION_BROWSER } : {}) },
        });
        let stalled = false;
        const stop = () => { stalled = true; try { process.kill(-p.pid!, 'SIGKILL'); } catch { p.kill('SIGKILL'); } };
        let quiet = setTimeout(stop, QUIET_MS);
        const onData = (b: Buffer) => {
          for (const m of b.toString().matchAll(/@hf-progress (\{.*\})/g)) {
            clearTimeout(quiet);
            quiet = setTimeout(stop, QUIET_MS);
            try { ctx.progress(Math.min(1, (JSON.parse(m[1]) as { pct: number }).pct / 100)); } catch { /* a partial line */ }
          }
        };
        p.stdout.on('data', onData);
        p.stderr.on('data', onData);
        p.on('error', (e) => { clearTimeout(quiet); reject(e); });
        p.on('close', (code) => {
          clearTimeout(quiet);
          // Anything the run left behind in its group (a browser) goes with it.
          try { process.kill(-p.pid!, 'SIGKILL'); } catch { /* already gone */ }
          if (code === 0) resolve('done');
          else if (stalled) resolve('stalled');
          else reject(new Error('The graphic didn’t render. Try again, or shorten the text.'));
        });
      });
      let result: 'done' | 'stalled' = 'stalled';
      for (let attempt = 0; attempt < ATTEMPTS && result === 'stalled'; attempt++) result = await once();
      if (result === 'stalled') throw new Error('The graphic took too long to render. Try again in a moment.');
      ctx.step(2);
      const info = await probe(outFile).catch(() => null);
      const name = `${tpl.name}: ${req.text.trim().slice(0, 32)}`;
      const meta = await saveFile(outFile, { name, kind: 'graphic', mime: 'video/webm', ext: 'webm' });
      return { id: meta.id, url: `/api/media/${meta.id}`, name, duration: info?.duration && info.duration > 0 ? info.duration : duration, width, height };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }));
}

export async function hyperframesVersion(): Promise<string> {
  return (JSON.parse(await readFile(require.resolve('hyperframes/package.json'), 'utf8')) as { version: string }).version;
}
