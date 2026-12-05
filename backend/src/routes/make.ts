import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ENGINES, type EngineStatus } from '@shared/engines';
import type { MotionRequest } from '@shared/motion';
import { hyperframesVersion, startMotion } from '../lib/motion';
import { BACKEND_ROOT, MODELS } from '../lib/paths';
import { earshotVersion, librosaVersion, opencvVersion, startBeats, startSound } from '../lib/sound';
import { validId } from '../lib/storage';
import { guard } from './connections';

const fail = (err: unknown, status = 400) => Response.json({ error: err instanceof Error ? err.message : 'Something went wrong.' }, { status });
const started = (job: { id: string; steps: string[] }) => Response.json({ jobId: job.id, steps: job.steps }, { status: 202 });

/** A motion graphic: { template, text, sub?, color?, aspect, duration? } → a job whose result is the clip. */
export async function MOTION(request: Request) {
  const body = (await request.json().catch(() => null)) as Partial<MotionRequest> | null;
  if (!body || typeof body.template !== 'string' || typeof body.text !== 'string') return fail(new Error('Choose a graphic and enter its text.'));
  try {
    return started(startMotion({ template: body.template as MotionRequest['template'], text: body.text, sub: typeof body.sub === 'string' ? body.sub : undefined, color: typeof body.color === 'string' ? body.color : undefined, aspect: typeof body.aspect === 'string' ? body.aspect : '9:16', duration: typeof body.duration === 'number' ? body.duration : undefined }));
  } catch (err) { return fail(err); }
}

/** A sound effect from words: { want, seconds? } → a job whose result is the sound. */
export async function SOUND(request: Request) {
  const body = (await request.json().catch(() => null)) as { want?: unknown; seconds?: unknown } | null;
  try { return started(startSound(body?.want, typeof body?.seconds === 'number' ? body.seconds : undefined)); } catch (err) { return fail(err); }
}

/** Beats in an uploaded music track: { id } → a job whose result is { bpm, beats, onsets }. */
export async function BEATS(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id || !validId(body.id)) return fail(new Error('Upload the music first.'));
  try { return started(await startBeats(body.id)); } catch { return fail(new Error('That upload wasn’t found.'), 404); }
}

// ---- Which engines this server has (admin only) ----
const require = createRequire(path.join(BACKEND_ROOT, 'package.json'));
const pkgVersion = (name: string) => (require(`${name}/package.json`) as { version: string }).version;
async function ffmpegVersion() {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { encoding: 'utf8', timeout: 10000 });
  if (r.status !== 0) throw new Error('not found');
  return r.stdout.split('\n')[0].replace(/^ffmpeg version\s+/, '').split(' ')[0];
}
const CHECKS: Record<string, () => Promise<{ version?: string; note?: string }>> = {
  ffmpeg: async () => ({ version: await ffmpegVersion() }),
  whisper: async () => {
    const dir = path.resolve(process.env.WHISPER_DIR || path.join(MODELS, 'sherpa-onnx-whisper-turbo'));
    if (existsSync(path.join(dir, 'turbo-tokens.txt'))) return { version: 'turbo', note: 'Local model ready' };
    if (process.env.STT_API_KEY) return { note: 'Using the connected speech-to-text service; the local model is not downloaded' };
    throw new Error('The local model is not downloaded and no speech-to-text service is connected');
  },
  remotion: async () => ({ version: pkgVersion('remotion') }),
  hyperframes: async () => ({ version: await hyperframesVersion() }),
  gsap: async () => ({ version: pkgVersion('gsap') }),
  earshot: async () => ({ version: await earshotVersion() }),
  librosa: async () => ({ version: await librosaVersion() }),
  opencv: async () => ({ version: await opencvVersion() }),
};

let cache: { at: number; list: EngineStatus[] } | null = null;
export async function ENGINES_STATUS(request: Request) {
  const no = guard(request);
  if (no) return no;
  if (!cache || Date.now() - cache.at > 60000) {
    const list = await Promise.all(ENGINES.map(async (e): Promise<EngineStatus> => {
      try { return { id: e.id, ok: true, ...(await CHECKS[e.id]()) }; } catch (err) {
        return { id: e.id, ok: false, note: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'Not installed on this server' : err instanceof Error ? err.message.slice(0, 140) : 'Not available' };
      }
    }));
    cache = { at: Date.now(), list };
  }
  return Response.json({ engines: cache.list }, { headers: { 'cache-control': 'no-store' } });
}
