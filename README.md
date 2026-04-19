# CasterAI

Synthetic playtesting for game studios. Watch a gameplay clip through four
distinct AI player personas — analytical veteran, fearful newcomer,
streamer, and detached observer — and see how each one reads the same
scene. The peak moment of a clip produces four entirely different
emotional outputs, revealing which player type the design is actually
serving.

Hackathon demo. The underlying persona models are mocked; the focus is
on product surface, UX, and the end-to-end content pipeline.

## Stack

React · TypeScript · Vite · Tailwind CSS · Recharts · Framer Motion ·
lucide-react

Data pipeline: OpenAI (GPT-4o-mini) for persona reactions and design
findings, ElevenLabs (v3 model) for emotional voice synthesis.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173.

## Project layout

```
caster-ai/
├── .github/workflows/production.yml   # CI → build + SFTP deploy on push to master
├── src/
│   ├── App.tsx             # full UI + mock scene data + findings
│   ├── usePersonaVoice.ts  # audio playback hook (stereo pan, ducking, mock fallback)
│   ├── main.tsx            # React entry
│   ├── index.css           # Tailwind layers + globals
│   └── vite-env.d.ts
├── scripts/
│   ├── gen_reactions_openai.mjs   # GPT → per-event × persona reactions
│   ├── gen_findings_openai.mjs    # GPT → design review (verdict + findings)
│   ├── gen_voices_elevenlabs.mjs  # ElevenLabs → 24 persona voice mp3s
│   └── list_voices.mjs            # helper: prints voices available to your API key
├── public/
│   ├── audio/              # generated mp3s — uploaded to S3 for production
│   └── voices/             # reference voice samples (local only, .gitignored)
└── index.html
```

## Production assets

The app loads gameplay clips and persona voice mp3s from S3:

- Video clips · `https://miever.s3.ap-east-1.amazonaws.com/static/caster-ai/{clipId}.mp4`
- Persona voices · `https://miever.s3.ap-east-1.amazonaws.com/static/caster-ai/audio/{sceneId}/{persona}_{event}.mp3`

Audio paths are namespaced by scene id so each clip has its own voice
set. Audio URL base is hardcoded in `src/usePersonaVoice.ts`.

## Adding a new clip

1. Add a new entry to `scenes[]` in `src/App.tsx` (metadata + events
   array; reactions can start empty).
2. Add the scene to `SCENES` in both `scripts/gen_reactions_openai.mjs`
   and `scripts/gen_voices_elevenlabs.mjs`.
3. Generate reactions:
   ```bash
   export OPENAI_API_KEY=sk-proj-...
   node scripts/gen_reactions_openai.mjs --scene <sceneId>
   # → scripts/generated_<sceneId>.txt  (paste into App.tsx)
   ```
4. Generate voices:
   ```bash
   export ELEVENLABS_API_KEY=sk_...
   node scripts/gen_voices_elevenlabs.mjs --scene <sceneId>
   # → public/audio/<sceneId>/*.mp3
   ```
5. Upload to S3:
   ```bash
   aws s3 sync public/audio/<sceneId>/ \
       s3://miever/static/caster-ai/audio/<sceneId>/ --acl public-read
   ```
6. Design findings (optional — hand-authoring is often quicker):
   ```bash
   node scripts/gen_findings_openai.mjs
   # → paste into the scene's `findings` + `summary` fields
   ```

## Deploy

Push to `master`. GitHub Actions runs `npm ci && npm run build`, then
SFTPs `./dist/*` to the server at `/home/ubuntu/caster-ai`. Required
repo secrets: `SERVER_IP`, `SSH_PRIVATE_KEY`.
