import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { probe } from './ffmpeg';
import { enqueue } from './jobs';
import { SCRIPTS } from './paths';
import { mediaPath, readMeta, saveFile } from './storage';

// Sound: earshot makes a sound effect from a few words, librosa finds the beats in music.
// Both run on the server's own CPU; nothing is sent to an outside service.

const EARSHOT = process.env.EARSHOT_PATH || 'earshot';
const PYTHON = process.env.PYTHON_PATH || 'python3';

function run(cmd: string, args: string[], ms: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (b: Buffer) => { out += b.toString(); });
    p.stderr.on('data', (b: Buffer) => { err = (err + b.toString()).slice(-600); });
    const timer = setTimeout(() => p.kill('SIGKILL'), ms);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error(err.trim().split('\n').pop() || `exit ${code}`)); });
  });
}

/** The request, kept to words: letters, numbers and plain punctuation, at most 120 characters. */
export function cleanWant(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^\p{L}\p{N} ,.'-]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^[-.,' ]+/, '').slice(0, 120);
}

export interface SoundResult { id: string; url: string; name: string; duration: number }

/** Make one sound effect from words and store it as media. */
export function startSound(wantRaw: unknown, seconds?: number) {
  const want = cleanWant(wantRaw);
  if (want.length < 3) throw new Error('Describe the sound in a few words, like “soft whoosh” or “camera shutter”.');
  return enqueue<SoundResult>('render', ['Making the sound', 'Saving it'], async (ctx) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cutroom-sound-'));
    try {
      ctx.step(0);
      const file = path.join(dir, 'sound.wav');
      const dur = seconds && seconds > 0 ? ['--dur', String(Math.min(8, Math.max(0.1, seconds)))] : [];
      try {
        // `--` ends the options, so the words can never be read as one.
        await run(EARSHOT, ['make', '-o', file, ...dur, '--', want], 90000);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('The sound engine isn’t installed on this server.');
        throw new Error(`Couldn’t make that sound. Try different words. (${err instanceof Error ? err.message.slice(0, 120) : 'unknown'})`);
      }
      ctx.step(1);
      const info = await probe(file);
      const name = want.charAt(0).toUpperCase() + want.slice(1, 40);
      const meta = await saveFile(file, { name, kind: 'sfx', mime: 'audio/wav', ext: 'wav' });
      return { id: meta.id, url: `/api/media/${meta.id}`, name, duration: Math.max(0.1, info.duration) };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

export interface BeatsResult { bpm: number; duration: number; beats: number[]; onsets: number[] }

/** Tempo and beat times of an uploaded music track. */
export async function startBeats(mediaId: string) {
  const meta = await readMeta(mediaId);
  if (!meta) throw new Error('not found');
  return enqueue<BeatsResult>('analyze', ['Listening for the beat'], async (ctx) => {
    ctx.step(0);
    try {
      return JSON.parse(await run(PYTHON, [path.join(SCRIPTS, 'beats.py'), mediaPath(mediaId, 'original', meta.ext)], 170000)) as BeatsResult;
    } catch (err) {
      throw new Error(/No module named/.test(String(err)) ? 'Beat detection isn’t installed on this server.' : 'Couldn’t find the beat in that track.');
    }
  });
}

export const earshotVersion = () => run(EARSHOT, ['--version'], 15000).then((s) => s.trim().split(/\s+/).pop() ?? '');
export const librosaVersion = () => run(PYTHON, ['-c', 'import librosa; print(librosa.__version__)'], 30000).then((s) => s.trim());
export const opencvVersion = () => run(PYTHON, ['-c', 'import cv2; print(cv2.__version__)'], 30000).then((s) => s.trim());
