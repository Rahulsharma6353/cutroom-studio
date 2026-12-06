// The open-source tools Cutroom is built on. One list, so the server can report which are
// installed and the admin site can show what each one does. Licences are recorded here because
// Cutroom is a product: nothing goes on this list without a licence that allows commercial use.

export interface EngineSpec {
  id: string;
  name: string;
  repo: string;
  licence: string;
  /** What it does inside Cutroom, in plain words. */
  role: string;
  /** core: the editor depends on it · wired: a feature uses it · ready: installed on the server, not used by a feature yet. */
  state: 'core' | 'wired' | 'ready';
}

export const ENGINES: EngineSpec[] = [
  { id: 'ffmpeg', name: 'FFmpeg', repo: 'FFmpeg/FFmpeg', licence: 'LGPL/GPL (used as a separate program)', state: 'core', role: 'Reads every upload, makes proxies, finds pauses and scene cuts, encodes exports.' },
  { id: 'whisper', name: 'Whisper', repo: 'openai/whisper (run through k2-fsa/sherpa-onnx)', licence: 'MIT / Apache-2.0', state: 'core', role: 'Word-timed transcripts for captions and filler-word cuts when no speech-to-text service is connected.' },
  { id: 'remotion', name: 'Remotion', repo: 'remotion-dev/remotion', licence: 'Remotion licence (company licence needed for 4+ people)', state: 'core', role: 'Draws every frame of the timeline for the final MP4 and the Premiere package.' },
  { id: 'hyperframes', name: 'HyperFrames', repo: 'heygen-com/hyperframes', licence: 'Apache-2.0', state: 'wired', role: 'Renders motion graphics (hero words, counters, title cards, lower thirds) as transparent clips for the Graphics layer.' },
  { id: 'gsap', name: 'GSAP', repo: 'greensock/GSAP', licence: 'GSAP standard licence (free, including commercial use)', state: 'wired', role: 'Animates the motion graphics HyperFrames renders.' },
  { id: 'earshot', name: 'earshot', repo: 'Leonxlnx/earshot', licence: 'MIT (its sounds are free for any use)', state: 'wired', role: 'Makes a sound effect from a few words, on the server, with no AI service.' },
  { id: 'librosa', name: 'librosa', repo: 'librosa/librosa', licence: 'ISC', state: 'wired', role: 'Finds the tempo and every beat in a music track, for cutting on the beat.' },
  { id: 'opencv', name: 'OpenCV + YuNet', repo: 'opencv/opencv', licence: 'Apache-2.0 / MIT', state: 'core', role: 'Tracks the speaker’s face so captions and graphics never cover it.' },
];

export interface EngineStatus { id: string; ok: boolean; version?: string; note?: string }

/** Tools from the creator's own editing setup that are agent workflows, not programs a server can call. */
export const NOT_ENGINES: { name: string; repo: string; licence: string; why: string }[] = [
  { name: 'explainroo', repo: 'vincentsch/explainroo', licence: 'MIT', why: 'Makes a whole narrated explainer from a script an AI agent writes. It becomes a Cutroom feature once there is an "Explainer" project type.' },
  { name: 'video-shotcraft', repo: 'Vincentwei1021/video-shotcraft', licence: 'Apache-2.0', why: 'A set of instructions an AI agent follows to make product promos. Its shot recipes can become Cutroom templates.' },
  { name: 'reanimate', repo: '(agent skill)', licence: 'n/a', why: 'An agent workflow for copying a reference animation frame by frame. It is the method behind "copy a video’s style", not a program.' },
  { name: 'three.js', repo: 'mrdoob/three.js', licence: 'MIT', why: 'A 3D library. It comes in with the first 3D motion template.' },
  { name: 'Openverse', repo: 'WordPress/openverse', licence: 'API; each sound has its own licence', why: 'A search service for real recorded sounds. It belongs on the Connections page as a sound source.' },
];
