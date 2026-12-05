// The outside services Cutroom can be connected to. This list is the whole contract:
// the server only ever stores and applies the settings named here, and the Connections
// page is drawn from it. Keys themselves never appear in this file or reach the browser.

export type ConnectionGroup = 'AI editor' | 'Captions' | 'Footage' | 'Generation' | 'Sound' | 'Web';

export interface ConnectionField {
  /** The server setting this fills (an environment variable name). */
  env: string;
  label: string;
  /** Secret fields are write-only: the browser sends them and only ever gets back the last 4 characters. */
  secret?: boolean;
  placeholder?: string;
  /** Used when the field is left empty. */
  fallback?: string;
  optional?: boolean;
}

export interface ConnectionSpec {
  id: string;
  name: string;
  group: ConnectionGroup;
  /** What connecting it does, in the creator's terms. */
  purpose: string;
  /** Where the key comes from. */
  keyFrom: string;
  fields: ConnectionField[];
  /** Whether the editor uses this service today, or the key is stored for a feature still being built. */
  used: 'now' | 'soon';
  /** What "Test" does, when a test exists. */
  test?: string;
}

export const CONNECTIONS: ConnectionSpec[] = [
  {
    id: 'anthropic', name: 'Anthropic', group: 'AI editor', used: 'now',
    purpose: 'Chat edits, styles from a description, and reading a reference video’s look. Without it the built-in rule-based editor answers.',
    keyFrom: 'Anthropic Console, API keys',
    fields: [
      { env: 'ANTHROPIC_API_KEY', label: 'API key', secret: true, placeholder: 'sk-ant-…' },
      { env: 'DIRECTOR_MODEL', label: 'Model', fallback: 'claude-opus-5-5', optional: true },
    ],
    test: 'Lists the models this key can use',
  },
  {
    id: 'stt', name: 'Speech-to-text', group: 'Captions', used: 'now',
    purpose: 'Word-timed transcripts for captions and filler-word cuts. Any OpenAI-compatible service works (OpenAI, Groq, self-hosted). Without it the local Whisper model is used, which is slow.',
    keyFrom: 'Your speech-to-text provider’s API keys page',
    fields: [
      { env: 'STT_API_KEY', label: 'API key', secret: true },
      { env: 'STT_BASE_URL', label: 'Base URL', fallback: 'https://api.openai.com/v1', optional: true },
      { env: 'STT_MODEL', label: 'Model', fallback: 'whisper-1', optional: true },
      { env: 'STT_LANGUAGE', label: 'Language hint', placeholder: 'hi for Hindi; empty to auto-detect', optional: true },
    ],
    test: 'Lists the models at the base URL',
  },
  {
    id: 'pexels', name: 'Pexels', group: 'Footage', used: 'soon',
    purpose: 'Licensed stock video and photos for B-roll matched to the script.',
    keyFrom: 'Pexels, Image & Video API',
    fields: [{ env: 'PEXELS_API_KEY', label: 'API key', secret: true }],
    test: 'Runs one small search',
  },
  {
    id: 'pixabay', name: 'Pixabay', group: 'Footage', used: 'soon',
    purpose: 'A second stock library for B-roll and photos.',
    keyFrom: 'Pixabay API documentation page (shown when signed in)',
    fields: [{ env: 'PIXABAY_API_KEY', label: 'API key', secret: true }],
    test: 'Runs one small search',
  },
  {
    id: 'fal', name: 'fal', group: 'Generation', used: 'soon',
    purpose: 'AI image and video generation placed straight on the timeline.',
    keyFrom: 'fal dashboard, Keys',
    fields: [{ env: 'FAL_KEY', label: 'API key', secret: true }],
  },
  {
    id: 'elevenlabs', name: 'ElevenLabs', group: 'Sound', used: 'soon',
    purpose: 'Generated sound effects and voice-over.',
    keyFrom: 'ElevenLabs, API keys',
    fields: [{ env: 'ELEVENLABS_API_KEY', label: 'API key', secret: true }],
    test: 'Lists the available models',
  },
  {
    id: 'freesound', name: 'Freesound', group: 'Sound', used: 'soon',
    purpose: 'Real recorded sound effects, searched by what happens on screen.',
    keyFrom: 'Freesound, API credentials',
    fields: [{ env: 'FREESOUND_API_KEY', label: 'API key', secret: true }],
    test: 'Runs one small search',
  },
  {
    id: 'tavily', name: 'Tavily', group: 'Web', used: 'soon',
    purpose: 'Web search, so the editor can look up facts, pages and clips for a video.',
    keyFrom: 'Tavily dashboard, API keys',
    fields: [{ env: 'TAVILY_API_KEY', label: 'API key', secret: true }],
    test: 'Runs one search (uses one credit)',
  },
];

export const findConnection = (id: string) => CONNECTIONS.find((c) => c.id === id);

/** What the browser is allowed to know about one connection. */
export interface ConnectionStatus {
  id: string;
  connected: boolean;
  /** saved: entered on the Connections page · server: set in the server's own environment. */
  source: 'saved' | 'server' | null;
  /** Per setting: the value for plain fields, or only a hint (last 4 characters) for secrets. */
  fields: Record<string, { set: boolean; value?: string; hint?: string }>;
  tested?: { ok: boolean; at: string; message: string };
}

/** The last 4 characters of a secret, enough to tell two keys apart and nothing more. */
export const hintOf = (secret: string) => (secret.length >= 12 ? `••••${secret.slice(-4)}` : '••••');
