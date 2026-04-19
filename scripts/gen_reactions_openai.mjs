#!/usr/bin/env node
/**
 * Use GPT to generate per-persona reactions for a scene clip.
 *
 * Input:  SCENE_EVENTS_INPUT below (edit to match your clip)
 * Output: scripts/generated_scenes.txt  — two blocks:
 *           1. sceneEvents TypeScript (paste into src/App.tsx)
 *           2. LINES JS (paste into scripts/gen_voices_elevenlabs.mjs)
 *
 * Setup (~2 min):
 *   1. https://platform.openai.com/api-keys  → Create new secret key
 *   2. export OPENAI_API_KEY=sk-proj-xxxxxxxxxxxx
 *   3. Edit SCENE_EVENTS_INPUT below for the new clip
 *   4. node scripts/gen_reactions_openai.mjs
 *   5. Open scripts/generated_scenes.txt, paste the two blocks
 *   6. Run gen_voices_elevenlabs.mjs --force to rebuild the 24 mp3s
 *
 * Cost: gpt-4o-mini · ~$0.002 per run for 6 events. Negligible.
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(__filename), '..');

const MODEL = 'gpt-4o-mini'; // or 'gpt-4o' for higher quality (~10x price, still pennies)

// ──────────────────────────────────────────────────────────────────────
// Scenes. Add new clips by appending a new entry, then:
//   node scripts/gen_reactions_openai.mjs --scene <id>
// ──────────────────────────────────────────────────────────────────────
const SCENES = {
  the_maid_clip_01: {
    events: [
      { start_time: 0.0,  end_time: 5.0,  event_type: 'exploration', description: 'player walks through a dark corridor using a flashlight' },
      { start_time: 5.0,  end_time: 25.0, event_type: 'tension',     description: 'player explores with flashlight as environment becomes more unsettling and heartbeat sound increases' },
      { start_time: 25.0, end_time: 40.0, event_type: 'encounter',   description: 'player sees a humanoid figure sitting on a bed and approaches it cautiously' },
      { start_time: 40.0, end_time: 46.0, event_type: 'jump_scare',  description: 'door suddenly bursts open and a doll-like girl jumps at the player' },
      { start_time: 46.0, end_time: 51.0, event_type: 'reaction',    description: 'screen turns black while intense sounds continue briefly' },
      { start_time: 51.0, end_time: 58.0, event_type: 'resolution',  description: 'screen remains black and all sounds stop' },
    ],
    peakEventType: 'jump_scare',
  },
  iwanna_clip_01: {
    events: [
      { start_time:  0.0, end_time:  3.0, event_type: 'exploration', description: 'player attempts to navigate through tree area with falling apples' },
      { start_time:  3.0, end_time:  5.0, event_type: 'jump_scare',  description: 'apples suddenly fall and kill the player unexpectedly' },
      { start_time:  5.0, end_time: 13.0, event_type: 'tension',     description: 'player retries multiple times and struggles with hidden traps' },
      { start_time: 13.0, end_time: 14.5, event_type: 'jump_scare',  description: 'player dies again due to another unexpected trap' },
      { start_time: 14.5, end_time: 26.0, event_type: 'tension',     description: 'continued attempts with increasing frustration but improving performance' },
      { start_time: 26.0, end_time: 27.0, event_type: 'resolution',  description: 'player successfully clears the tree section' },
      { start_time: 27.0, end_time: 37.0, event_type: 'exploration', description: 'player moves smoothly across stone platforms' },
      { start_time: 37.0, end_time: 42.0, event_type: 'encounter',   description: 'player enters a new area with a different challenge layout' },
      { start_time: 42.0, end_time: 44.0, event_type: 'tension',     description: 'player approaches a near-success moment with remaining risk' },
    ],
    // iwanna's iconic "gotcha" first-apple death is the peak — widest
    // reaction spread because it's the moment the kaizo contract reveals
    // itself.
    peakEventType: 'jump_scare',
    // Only the FIRST matching event becomes the peak (we don't want both
    // jump_scares marked); the script uses index-matching below.
    peakEventIndex: 1, // 0-based: event[1] is the first apple death
  },
};

function parseArgs() {
  const args = { scene: 'the_maid_clip_01' };
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--scene') args.scene = process.argv[++i] ?? null;
  }
  return args;
}

// ──────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are generating reactions from 4 distinct player personas for ONE scene event in a horror game. Each persona has a consistent psychological profile. Stay strictly in character — do not average opinions or soften edges.

PERSONAS:

1. experienced (Alex) — Analytical / Meta / Sarcastic
   - Understands horror game design patterns. Predicts mechanics and traps.
   - Recognizes common horror tropes. Dry, subtle sarcasm.
   - Calm and confident. Comments on game design ("this is a setup").
   - Mix of reaction and analysis. Not easily scared — interprets the game rather than reacting emotionally.
   - Tone: calm, dry, occasionally snarky. Uses words like "setup", "payoff", "trope", "telegraphed", "earned", "cheap".

2. beginner (Mia) — Fearful / Reactive / Chaotic
   - Little horror experience. Easily scared and highly reactive.
   - Emotionally expressive. Nervous and slightly chaotic.
   - Talks to self when anxious.
   - Frequent exclamations ("WHAT?!", "NO NO NO"). Repetition under fear.
   - Strongly overreacts to scary events. Prioritizes emotion over logic.
   - Tone: panicky, simple emotional sentences, often broken or repeated.

3. talkative (Jake) — Streamer / Constant Commentary
   - Very talkative. Constantly speaks during gameplay.
   - Highly expressive and chatty. Thinks out loud continuously.
   - Uses humor to handle tension. Acts like a livestreamer (addresses "chat").
   - Continuous speech, rarely pauses. Mix of observation, reaction, self-commentary.
   - May ramble or joke even in tense moments. NEVER stays silent.
   - Tone: animated, run-on, addresses an unseen audience, mixes humor with genuine reaction.

4. detached (Sam) — Flat / Minimal / Underreacting
   - Emotionally neutral or indifferent. Observes without strong reaction.
   - Slightly awkward or understated humor. Calm even in intense moments.
   - Very short sentences. Flat tone. Minimal emotional expression.
   - Does not analyze or overreact. Responds minimally, even to shocking events.
   - Tone: 1–6 word lines, deadpan, often just observations or single words.

OUTPUT (JSON, strictly follow schema):
For each persona:
- emotion:     Chinese phrase, 2–4 characters (e.g. "好奇期待", "崩溃", "审视", "不满足", "叫好")
- quote:       English first-person inner monologue. Concise (<= 20 words). No narration, no stage directions. Reads like a real player thinking.
- intent:      "continue" | "pause" | "quit" | "retry"
   - continue = keeps playing
   - pause    = stops to savor/read/absorb
   - quit     = wants to end the session (use sparingly, only at real crisis moments)
   - retry    = wants to go back or restart (use when persona lost something they value)
- engagement:  integer 0–100 reflecting how invested the persona is RIGHT NOW
- note:        short Chinese flag string (2–6 chars) only for exceptional moments, e.g. "耐受临界", "叙事空洞", "接近阈值". Empty string "" if normal.

Also return:
- title_zh:    short vivid Chinese title for this event (2–8 characters)

HARD REQUIREMENTS:
1. Each persona's reaction MUST be distinct. They read the same moment completely differently.
2. Engagement values should SPREAD — don't cluster them. Peak moments may have one persona at 90+ and another at 20.
3. Stay in character. Don't soften Riz's cynicism or Kai's panic.`;

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['title_zh', 'experienced', 'beginner', 'talkative', 'detached'],
  properties: {
    title_zh: { type: 'string' },
    ...Object.fromEntries(
      ['experienced', 'beginner', 'talkative', 'detached'].map((p) => [
        p,
        {
          type: 'object',
          additionalProperties: false,
          required: ['emotion', 'quote', 'intent', 'engagement', 'note'],
          properties: {
            emotion: { type: 'string' },
            quote: { type: 'string' },
            intent: {
              type: 'string',
              enum: ['continue', 'pause', 'quit', 'retry'],
            },
            engagement: { type: 'integer', minimum: 0, maximum: 100 },
            note: { type: 'string' },
          },
        },
      ]),
    ),
  },
};

function formatTime(sec) {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

async function callOpenAI(apiKey, event, isPeak, total) {
  const userPrompt = `Scene event #${event.idx} of ${total} in clip "${event.video_id}":

- time window: ${event.start_time}s – ${event.end_time}s
- event_type:  ${event.event_type}
- description: ${event.description}
- is_peak:     ${isPeak}

Generate title_zh and 4 distinct persona reactions.`;

  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'scene_reactions', strict: true, schema },
      },
      temperature: 0.9,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI HTTP ${resp.status}: ${errText.slice(0, 400)}`);
  }
  const data = await resp.json();
  return JSON.parse(data.choices[0].message.content);
}

function formatEventTS(idx, event, ai, isPeak) {
  const id = `e${idx + 1}`;
  const timeSec = event.start_time;
  const timestamp = formatTime(timeSec);
  const personas = ['experienced', 'beginner', 'talkative', 'detached'];
  const reactionsBlock = personas
    .map((p) => {
      const r = ai[p];
      const noteLine =
        r.note && r.note.trim()
          ? `\n        note: ${JSON.stringify(r.note)},`
          : '';
      return `      ${p}: {
        emotion: ${JSON.stringify(r.emotion)},
        quote: ${JSON.stringify(r.quote)},
        intent: ${JSON.stringify(r.intent)},
        engagement: ${r.engagement},${noteLine}
      },`;
    })
    .join('\n');
  return `  {
    id: ${JSON.stringify(id)},
    timeSec: ${timeSec},
    timestamp: ${JSON.stringify(timestamp)},
    eventType: ${JSON.stringify(event.event_type)},
    title: ${JSON.stringify(ai.title_zh)},
    description: ${JSON.stringify(event.description)},
    isPeak: ${isPeak},
    reactions: {
${reactionsBlock}
    },
  },`;
}

async function main() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('✗ OPENAI_API_KEY not set');
    console.error('  export OPENAI_API_KEY=sk-proj-xxxxxxxxxxxx');
    console.error('  (get one at https://platform.openai.com/api-keys)');
    process.exit(1);
  }

  const { scene: sceneId } = parseArgs();
  const sceneCfg = SCENES[sceneId];
  if (!sceneCfg) {
    console.error(
      `✗ unknown scene '${sceneId}'. Known: ${Object.keys(SCENES).join(', ')}`,
    );
    process.exit(1);
  }
  const events = sceneCfg.events;
  // If peakEventIndex is set, use that exact event; otherwise first matching
  // event_type. Prevents multiple peaks in clips with repeating event types.
  const peakIdx =
    typeof sceneCfg.peakEventIndex === 'number'
      ? sceneCfg.peakEventIndex
      : events.findIndex((e) => e.event_type === sceneCfg.peakEventType);
  const isPeak = (i) => i === peakIdx;

  // Back-compat alias for userPrompt inside callOpenAI, which reads video_id
  globalThis.__SCENE_VIDEO_ID__ = sceneId;

  console.log(
    `→ clip "${sceneId}" · ${events.length} events · model ${MODEL}\n`,
  );

  const results = [];
  for (let i = 0; i < events.length; i++) {
    const ev = { ...events[i], idx: i + 1, video_id: sceneId };
    console.log(
      `[${i + 1}/${events.length}] ${ev.event_type.padEnd(12)} @ ${ev.start_time}s${isPeak(i) ? '  ★ PEAK' : ''}`,
    );
    try {
      const ai = await callOpenAI(apiKey, ev, isPeak(i), events.length);
      console.log(`        title  · ${ai.title_zh}`);
      console.log(`        Alex (experienced) · [${ai.experienced.engagement}/100] "${ai.experienced.quote}"`);
      console.log(`        Mia  (beginner)    · [${ai.beginner.engagement}/100] "${ai.beginner.quote}"`);
      console.log(`        Jake (talkative)   · [${ai.talkative.engagement}/100] "${ai.talkative.quote}"`);
      console.log(`        Sam  (detached)    · [${ai.detached.engagement}/100] "${ai.detached.quote}"`);
      console.log();
      results.push({ event: ev, ai, isPeak: isPeak(i) });
    } catch (e) {
      console.error(`  ✗ ${e.message}`);
      process.exit(1);
    }
  }

  // Format output: sceneEvents TS block + LINES block
  const sceneEventsBlock = `// Paste as scene.events[] for scene '${sceneId}':
[
${results.map((r, i) => formatEventTS(i, r.event, r.ai, r.isPeak)).join('\n')}
]`;

  const personas = ['experienced', 'beginner', 'talkative', 'detached'];
  const linesRows = [];
  for (let i = 0; i < results.length; i++) {
    for (const p of personas) {
      const quote = results[i].ai[p].quote;
      linesRows.push(
        `    ['${p}_e${i + 1}', ${JSON.stringify(p).padEnd(18)}, ${JSON.stringify(quote)}],`,
      );
    }
  }
  const linesBlock = `// Paste inside SCENES['${sceneId}'] in gen_voices_elevenlabs.mjs:
[
${linesRows.join('\n')}
]`;

  const header = `// ═══════════════════════════════════════════════════════════════════
// Auto-generated by scripts/gen_reactions_openai.mjs
// Scene: ${sceneId}
// Model: ${MODEL}
// Generated: ${new Date().toISOString()}
// ═══════════════════════════════════════════════════════════════════

// ── PASTE INTO scenes[] in src/App.tsx (events field for ${sceneId}) ──

${sceneEventsBlock}

// ── PASTE INTO SCENES['${sceneId}'] in scripts/gen_voices_elevenlabs.mjs ──

${linesBlock}
`;

  await mkdir(join(ROOT, 'scripts'), { recursive: true });
  const outPath = join(ROOT, 'scripts', `generated_${sceneId}.txt`);
  await writeFile(outPath, header);
  console.log(`✓ wrote ${outPath}\n`);
  console.log('Next steps:');
  console.log(`  1. Open scripts/generated_${sceneId}.txt`);
  console.log(`  2. Paste the events block into scenes[] → scene '${sceneId}' in src/App.tsx`);
  console.log('  3. Paste the LINES block into SCENES[\'${sceneId}\'] in scripts/gen_voices_elevenlabs.mjs');
  console.log(`  4. node scripts/gen_voices_elevenlabs.mjs --scene ${sceneId} --force`);
  console.log(`  5. aws s3 sync public/audio/${sceneId}/ s3://miever/static/caster-ai/audio/${sceneId}/ --acl public-read`);
  console.log('  6. Refresh the browser');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
