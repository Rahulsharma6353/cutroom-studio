# Cutroom Studio

AI video editor for short-form creators: drop footage, get a first cut (pauses out, captions on,
UI graphics and sound placed, all kept clear of the speaker's face), refine it by chatting about a
selected part, then export an MP4 or a Premiere Pro project.

## Editing styles

Every video is cut in an **editing style**: one object (`shared/src/style.ts`, `EditStyle`) holding the pace
and what gets cut, the caption look, colour grade and camera feel, B-roll, graphics and sound. The built-in
templates, styles a creator describes in words, and styles read off a reference video are all that same
shape, so one function (`cutInStyle` in `shared/src/autoEdit.ts`) makes the first cut for any of them.

- **Templates** (Home, Templates): the built-in styles. Use one, or copy it to My styles and change it.
- **Describe it**: `POST /api/style` turns a description into a style. With `ANTHROPIC_API_KEY` the AI
  director fills in the settings; without it the built-in reader (`styleFromDescription`) does.
- **Copy a video's style**: `POST /api/style/reference` on an uploaded video counts its cuts (FFmpeg scene
  detection) for the pace and measures colour; with `ANTHROPIC_API_KEY` it also reads the caption look off
  sampled frames. Without the key only pace and grade are measured and the rest starts from a template.
- **In the editor**, the Style panel changes any setting. Look and caption changes show at once; cut, B-roll
  and sound changes apply on **Re-cut**, which cuts the original footage again (undoable). Save the result
  to My styles to reuse it. Own styles are kept in the browser (`localStorage`) until accounts exist.
- **Layers**: each track can be hidden (left out of preview and export) or locked from its header.
  Double-click a clip for its settings (timing, zoom, opacity, graphic text).

## Admin site (Connections)

Service keys are managed on a **separate admin site**, not inside the editor. Creators never see it.
It lives in `admin/` (Vite + React), builds to one HTML file, and the API server serves it at **`/admin`**
(for example `https://your-api-server/admin`). To put it on its own domain instead, host `admin/dist/index.html`
anywhere and build with `VITE_API_URL` set to the API server.

- Off until the server has `CUTROOM_ADMIN_KEY` set; that key unlocks the site and encrypts what is saved.
  It is separate from the studio passcode (`CUTROOM_PASSCODE`), which does not open the admin site.
- Services are listed in `shared/src/connections.ts`. Only the settings named there can be stored or applied.
- Keys are saved AES-256-GCM encrypted in `STORAGE_DIR/connections.enc`, applied to the server's settings at
  boot and on save, and never returned: the browser only gets "connected" and the last 4 characters.
- `GET/PUT/DELETE /api/admin/connections[/:id]` and `POST /api/admin/connections/:id/test` need the
  `x-cutroom-admin` header. Wrong keys are rate-limited.
- Used by the editor today: Anthropic (AI editor) and speech-to-text. Pexels, Pixabay, fal, ElevenLabs,
  Freesound and Tavily are stored ready for B-roll search, generation, sound and web search as those land.
- `STORAGE_DIR` must be on a persistent disk, or saved keys are lost on redeploy.
- Local: `npm run dev` also starts the admin site on http://localhost:3100.

## Engines

The open-source tools Cutroom runs on its own server are listed in `shared/src/engines.ts` with their
repositories and licences, and the admin site's **Engines** tab shows which are working (`GET /api/admin/engines`).

| Engine | Used for | Where |
| --- | --- | --- |
| FFmpeg, Whisper, Remotion, OpenCV | Reading media, transcripts, final renders, face tracking | already core |
| HyperFrames + GSAP | Motion graphics (hero word, counter, title card, lower third) rendered as transparent WebM clips for the Graphics layer | `POST /api/motion`, `backend/src/lib/motion.ts`, Create tab |
| earshot | A sound effect from a few words, made on the CPU | `POST /api/sound`, `backend/src/lib/sound.ts`, Audio tab |
| librosa | Tempo and beat times of a music track | `POST /api/beats`, `backend/scripts/beats.py` (no editor UI yet) |

Motion pages are written from fixed templates; the creator's words are inserted only as escaped text and the
page loads nothing from the network. HyperFrames' frame capture can stall on small or GPU-less machines, so a
run that goes quiet for 45 s is stopped and retried (up to 4 times); check its reliability on the real server.

## Folders

```
Cutroom/
├── admin/      Admin site (Vite): connect service keys. Served by the backend at /admin.
├── frontend/   Web app (Next.js): dashboard, new-video sheet, editor. Talks only to the backend.
├── backend/    API server (Hono on Node): uploads, analysis, AI director, MP4 render, Premiere export.
└── shared/     Code both sides use: timeline model and edit operations, the video frame renderer
                (the editor preview and the server render draw through the same component),
                caption layout, fonts, brand marks and sound effects.
```

| Path | What it is |
| --- | --- |
| `shared/src/types.ts`, `ops.ts` | Timeline model, `EditOp` contract, validation, applying ops |
| `shared/src/frame/` | `Frame.tsx` (one frame of the edit), `UICard.tsx` (motion graphics), caption layout |
| `shared/src/styles/frame.css` | Styles for the video frame only (used by the renderer and the editor) |
| `shared/assets/` | Brand marks and sound effects, served by the backend at `/brand` and `/sfx` |
| `backend/src/server.ts` | Routes: `upload`, `media/:id`, `analyze`, `jobs/:id`, `director`, `style`, `style/reference`, `export`, `exports/:id` |
| `backend/src/lib/` | Storage, FFmpeg, speech-to-text, job queue, analysis, render, Premiere export, director |
| `backend/composition/` | Remotion composition the renderer bundles |
| `backend/scripts/` | Face tracking, local transcription, Premiere packager, layer renders, model setup |
| `backend/models/` | YuNet face detector; Whisper turbo after `npm run setup` |
| `frontend/src/ui/` | Home, template gallery, style builder, new-video sheet, editor |
| `frontend/preview/` | Single-file, server-free design preview (`npm run preview:build -w frontend`) |

## Run it

Needs Node 20+, FFmpeg (`ffmpeg` and `ffprobe` on PATH), Python 3 and `zip`.

```bash
npm install                            # installs all three packages
npm run setup                          # Python packages + models (Whisper turbo ~1 GB, YuNet)
cp backend/.env.example backend/.env   # add keys (see below)
npm run dev                            # API on :4000, web app on http://localhost:3000
```

The web app proxies `/api`, `/sfx` and `/brand` to the backend (`BACKEND_URL`, default
`http://127.0.0.1:4000`). Uploads go straight from the browser to the backend
(`NEXT_PUBLIC_API_URL`, default this host on port 4000) so large files are never buffered.

| Backend setting | What it turns on | Without it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Chat edits planned by the AI director (`DIRECTOR_MODEL`, default `claude-opus-5-5`) | Built-in rule-based planner |
| `STT_API_KEY` | Fast speech-to-text through an OpenAI-compatible API | Local Whisper turbo after `npm run setup` (a few minutes per minute of footage on CPU); no model, no captions |
| `STT_LANGUAGE` | Language hint, e.g. `hi` | English |
| `REMOTION_BROWSER` | Use an existing headless Chrome for rendering | Remotion downloads one on first export |
| `STORAGE_DIR` | Where uploads and exports live | `backend/storage` |

The first export bundles the renderer (about 20–40 s); later exports reuse it.
The model name lives only in backend env and never reaches the browser.

## What works now

- **Uploads** stream to storage with progress (up to 10 GB a file).
- **Analysis** per A-roll: probe, 540p proxy, pause detection, speech-to-text with word timings,
  and a face track on every other frame, so captions and cards are laid out clear of the head.
- **First cut** in the house style: pixel captions with letter-by-letter reveals, punch-ins,
  light glass UI cards, sound design. Notes typed in the new-video sheet ride along
  ("add music", "captions off").
- **Editor**: timeline, selection-scoped chat, change-sets with keep/undo, captions, audio, create.
- **Export**: MP4 (H.264/H.265), ProRes, WebM, GIF, MP3, WAV, 720p–4K, 24–60 fps, whole video or
  a selection; or a **Premiere Pro project (.zip)** with every caption phrase and graphic as its
  own transparent clip, B-roll, music and sound effects on their own tracks.
- **Layout rules**: everything inside a title-safe area (6% sides, 7% top, 10% bottom); each
  caption phrase sized to fit beside, below or above the head for its whole time on screen;
  cards ride beside the head.

## Not real yet

- Stock B-roll search, image/video generation, screen recording, music and SFX libraries:
  jobs are simulated and render as labelled placeholders.
- Auth, database and saved projects (state lives in the browser tab; the dashboard shows samples).
- Jobs run in-process (`backend/src/lib/jobs.ts`); move to Redis + BullMQ workers before launch.
- Storage is local disk (`backend/src/lib/storage.ts`); swap for R2/S3 with the same interface.

## Licences to sort before launch

- **Remotion**: an app that renders videos for users needs the *Remotion for Automators*
  company licence once the company has 4+ people ($0.01 per render, $100/month minimum).
- Stock, music and SFX sources need their own licences once they are wired in.
