#!/usr/bin/env node
/**
 * Generate persona voice lines via the ElevenLabs API, scoped by scene.
 *
 * Requires Node 18+ (for built-in fetch). Zero npm dependencies.
 *
 * Run:
 *   export ELEVENLABS_API_KEY=sk_xxxxxxxxxxxx
 *
 *   # all lines for scene 1 (default):
 *   node scripts/gen_voices_elevenlabs.mjs
 *
 *   # all lines for scene 2:
 *   node scripts/gen_voices_elevenlabs.mjs --scene iwanna_clip_01
 *
 *   # all scenes:
 *   node scripts/gen_voices_elevenlabs.mjs --scene all
 *
 *   # regenerate one line (key is scoped per-scene):
 *   node scripts/gen_voices_elevenlabs.mjs --scene iwanna_clip_01 --only experienced_e2
 *
 *   # force-overwrite:
 *   node scripts/gen_voices_elevenlabs.mjs --force
 *
 * Output layout:
 *   public/audio/{sceneId}/{persona}_{event}.mp3
 *
 * After running, upload to S3:
 *   aws s3 sync public/audio/{sceneId}/ s3://miever/static/caster-ai/audio/{sceneId}/ --acl public-read
 */

import { writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(__filename), '..');
const AUDIO_DIR_BASE = join(ROOT, 'public', 'audio');
const API_BASE = 'https://api.elevenlabs.io/v1';

// ──────────────────────────────────────────────────────────────────────
// Voice assignment. Default: public preset voice IDs (Rachel / Josh /
// Daniel / Elli). Replace with your own from the Voices page if you want.
// ──────────────────────────────────────────────────────────────────────
// Cast, specified BY NAME. The script resolves names to voice IDs at
// startup via /v1/voices so transcription typos are impossible.
// (Your API key needs voices_read permission for this lookup.)
const VOICE_NAMES = {
  experienced: 'Callum', // husky trickster — dry, slightly wry, analytical
  beginner:    'Laura',  // young, enthusiast, quirky — sells nervous panic
  talkative:   'Liam',   // young, energetic, social media creator — streamer
  detached:    'Bill',   // old, wise, mature, balanced — flat short-line delivery
};

// Try v3 first (supports [emotion] tags); auto-fallback to v2 on 422.
const MODEL_PRIMARY = 'eleven_v3';
const MODEL_FALLBACK = 'eleven_multilingual_v2';

// Lines keyed by scene id. Emotion tags in [brackets] are read by ElevenLabs v3 inline.
const SCENES = {
  the_maid_clip_01: [
    // ── Alex (experienced) — analytical, calm, dry sarcasm ──
    ['experienced_e1', 'experienced', "[calm, observing] Dark corridor, handheld flashlight. Textbook opening."],
    ['experienced_e2', 'experienced', "[dry] There's the heartbeat audio. Twenty seconds till something jumps out. Watch."],
    ['experienced_e3', 'experienced', "[thoughtful] Classic still figure. She'll either stay still, or move when we look away."],
    ['experienced_e4', 'experienced', "[amused, dry] Ha. The still figure was the decoy. Well-played misdirect."],
    ['experienced_e5', 'experienced', "[appreciating] Blackout with audio. Cheaper to render, way more effective. Smart."],
    ['experienced_e6', 'experienced', "[measured] Ending on complete silence. Bold. I'd hold it one more second, honestly."],

    // ── Mia (beginner) — fearful, reactive, chaotic ──
    ['beginner_e1', 'beginner', "[nervous, small] Oh no, it's so dark, I really really don't like this."],
    ['beginner_e2', 'beginner', "[frantic] Why is the heartbeat so LOUD? That's not my heart, right? Make it stop, make it stop."],
    ['beginner_e3', 'beginner', "[terrified, rapid] Is that a person?! Why is she just sitting there? Don't approach, don't approach!"],
    ['beginner_e4', 'beginner', "[screaming, giving up] AHHH NO NO NO I'M DONE I'M DONE TURNING THIS OFF!"],
    ['beginner_e5', 'beginner', "[panicking, pleading] What's happening, I can't see anything, please please please be over."],
    ['beginner_e6', 'beginner', "[shaky, relieved] Is it... is it over? Can I breathe now? I need a minute."],

    // ── Jake (talkative) — streamer, constant commentary ──
    ['talkative_e1', 'talkative', "[hyped] Alright chat, into the spooky hallway we go — fresh flashlight batteries, let's do this."],
    ['talkative_e2', 'talkative', "[animated, joking] Heartbeat's kicking in, classic horror move — if you're new to the channel, welcome, we're cooked."],
    ['talkative_e3', 'talkative', "[mock bravado] Oh hello, lady on the bed — chat, do we say hi? We're saying hi. This is fine."],
    ['talkative_e4', 'talkative', "[shouting, exhilarated] OH MY GOD WHAT WAS THAT — chat, CHAT, did you see that, where did she come from?!"],
    ['talkative_e5', 'talkative', "[narrating fast] Annnnd we're black-screened — death transition? Cutscene? Someone in chat tell me."],
    ['talkative_e6', 'talkative', "[processing, still talking] And scene? Just like that? Kind of bold, kind of broken. Chat, hit the bell."],

    // ── Sam (detached) — flat, minimal, underreacting ──
    ['detached_e1', 'detached', "[flat] Dark hallway."],
    ['detached_e2', 'detached', "[deadpan] Heartbeat. Loud."],
    ['detached_e3', 'detached', "[neutral] Someone's on the bed."],
    ['detached_e4', 'detached', "[unchanged] Oh. That happened."],
    ['detached_e5', 'detached', "[observational] Black screen. Sound's still going."],
    ['detached_e6', 'detached', "[flat] Done."],
  ],

  iwanna_clip_01: [
    // ── Alex (experienced) — analytical, pattern-savvy, deadpan ──
    ['experienced_e1', 'experienced', "[recognizing, dry] I Wanna Be The Guy. Do not stand under the pretty apples."],
    ['experienced_e2', 'experienced', "[smug, amused] Yep. That apple was loaded. Called it."],
    ['experienced_e3', 'experienced', "[methodical, matter-of-fact] Two blind tries is the toll. That's the design."],
    ['experienced_e4', 'experienced', "[analyzing, flat] Second unfair apple. Designer wants us desensitized."],
    ['experienced_e5', 'experienced', "[focused] Getting the rhythm. Two rows left to the safe path."],
    ['experienced_e6', 'experienced', "[satisfied] Clean. Muscle memory kicked in around attempt five."],
    ['experienced_e7', 'experienced', "[suspicious, wry] Calm section. They always give you one before the punch."],
    ['experienced_e8', 'experienced', "[bracing, dry] New hazard set. Here comes the next cheap death."],
    ['experienced_e9', 'experienced', "[focused, low] One pixel-perfect jump. This is where runs die."],

    // ── Mia (beginner) — fearful, reactive, chaotic ──
    ['beginner_e1', 'beginner', "[cheerful, innocent] Oh, a cute little tree level! This one looks fine."],
    ['beginner_e2', 'beginner', "[outraged, shocked] WHAT?! I didn't even DO anything, the APPLE killed me?!"],
    ['beginner_e3', 'beginner', "[frantic] Every apple is a TRAP, how am I supposed to know which?!"],
    ['beginner_e4', 'beginner', "[melting down] NO NO NO not AGAIN, I literally can't do this."],
    ['beginner_e5', 'beginner', "[coping, breathy] Okay... okay... don't look at the red ones... breathe."],
    ['beginner_e6', 'beginner', "[elated, shocked] I DID IT?! I actually did it! Oh my GOD!"],
    ['beginner_e7', 'beginner', "[relieved, soft] Oh thank goodness, platforms. I can do platforms."],
    ['beginner_e8', 'beginner', "[deflated, tired] There's MORE? Please tell me this one's easier."],
    ['beginner_e9', 'beginner', "[pleading, desperate] Please, please PLEASE just let me make it."],

    // ── Jake (talkative) — streamer, constant commentary ──
    ['talkative_e1', 'talkative', "[performing, hyped] Chat, I Wanna Be The Guy — buckle up, this is gonna be pain."],
    ['talkative_e2', 'talkative', "[electrified, shouting] NO WAY — chat, chat, an APPLE, an APPLE just murdered me!"],
    ['talkative_e3', 'talkative', "[ranting, animated] Strat is trial, error, and crying, chat. Tag it as hashtag life."],
    ['talkative_e4', 'talkative', "[cackling] RIP me — chat, is anyone else rooting for the apples now?"],
    ['talkative_e5', 'talkative', "[rallying, excited] We're LEARNING, chat! This is growth! This is character development!"],
    ['talkative_e6', 'talkative', "[triumphant, shouting] LET'S GO chat, mash the follow button, we earned this one!"],
    ['talkative_e7', 'talkative', "[cruising, casual] Victory lap, chat — normal game activities, nothing can go wrong."],
    ['talkative_e8', 'talkative', "[curious, animated] Chat there's a NEW THING — no idea what it does, let's find out!"],
    ['talkative_e9', 'talkative', "[electrified, pleading] ONE JUMP chat, ONE JUMP from freedom, somebody pray for me!"],

    // ── Sam (detached) — flat, minimal, underreacting ──
    ['detached_e1', 'detached', "[flat] Trees."],
    ['detached_e2', 'detached', "[bemused, deadpan] Huh. That's new."],
    ['detached_e3', 'detached', "[flat, accepting] Still apples."],
    ['detached_e4', 'detached', "[flat] Dead again."],
    ['detached_e5', 'detached', "[quiet, observational] Getting closer."],
    ['detached_e6', 'detached', "[mild relief, flat] Passed it."],
    ['detached_e7', 'detached', "[flat] Stones."],
    ['detached_e8', 'detached', "[flat, observational] New room."],
    ['detached_e9', 'detached', "[mild interest, flat] Almost there."],
  ],
};

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function synthesize({ apiKey, voiceId, text, outPath, model }) {
  const url = `${API_BASE}/text-to-speech/${voiceId}`;
  const body = {
    text,
    model_id: model,
    voice_settings: {
      stability: 0.4,
      similarity_boost: 0.75,
      style: 0.55,
      use_speaker_boost: true,
    },
  };
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    const err = new Error(`HTTP ${resp.status}: ${errText.slice(0, 300)}`);
    err.status = resp.status;
    throw err;
  }

  const arrBuf = await resp.arrayBuffer();
  await writeFile(outPath, Buffer.from(arrBuf));
}

async function synthesizeWithFallback({ apiKey, voiceId, text, outPath }) {
  try {
    await synthesize({ apiKey, voiceId, text, outPath, model: MODEL_PRIMARY });
    return MODEL_PRIMARY;
  } catch (e) {
    if (e.status === 422 || e.status === 400) {
      console.log(`    (${MODEL_PRIMARY} rejected → trying ${MODEL_FALLBACK})`);
      await synthesize({ apiKey, voiceId, text, outPath, model: MODEL_FALLBACK });
      return MODEL_FALLBACK;
    }
    throw e;
  }
}

function parseArgs() {
  const args = { only: null, force: false, scene: 'the_maid_clip_01' };
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--force') args.force = true;
    else if (a === '--only') args.only = process.argv[++i] ?? null;
    else if (a === '--scene') args.scene = process.argv[++i] ?? null;
  }
  return args;
}

async function resolveVoiceIds(apiKey, names) {
  const resp = await fetch(`${API_BASE}/voices`, {
    headers: { 'xi-api-key': apiKey },
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(
      `voice lookup failed (HTTP ${resp.status}): ${errText.slice(0, 200)}\n` +
        '  → your API key probably lacks voices_read permission.\n' +
        '  → regenerate the key with Text to Speech + Voices Read both enabled.',
    );
  }
  const { voices } = await resp.json();
  const ids = {};
  console.log('→ resolving voices by name');
  for (const [persona, name] of Object.entries(names)) {
    const match = voices.find(
      (v) => v.name.toLowerCase().startsWith(name.toLowerCase()),
    );
    if (!match) {
      throw new Error(
        `no voice in your account matches name '${name}' for ${persona}.\n` +
          `  → run: node scripts/list_voices.mjs  to see what's available`,
      );
    }
    ids[persona] = match.voice_id;
    console.log(`   ${persona.padEnd(16)} → ${match.name}  (${match.voice_id})`);
  }
  return ids;
}

async function main() {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error(
      '✗ ELEVENLABS_API_KEY not set.\n  run:  export ELEVENLABS_API_KEY=sk_xxxxxxxxxxxx',
    );
    process.exit(1);
  }

  const { only, force, scene } = parseArgs();
  const sceneIds =
    scene === 'all' ? Object.keys(SCENES) : [scene];

  for (const sceneId of sceneIds) {
    if (!SCENES[sceneId]) {
      console.error(
        `✗ unknown scene id '${sceneId}'. Known: ${Object.keys(SCENES).join(', ')}`,
      );
      process.exit(1);
    }
  }

  const VOICE_IDS = await resolveVoiceIds(apiKey, VOICE_NAMES);

  for (const sceneId of sceneIds) {
    const audioDir = join(AUDIO_DIR_BASE, sceneId);
    await mkdir(audioDir, { recursive: true });

    const lines = SCENES[sceneId];
    const jobs = lines.filter(([key]) => !only || key === only);
    if (jobs.length === 0) {
      console.error(`✗ no line in ${sceneId} matches --only=${only}`);
      continue;
    }

    console.log(
      `\n── scene ${sceneId} · generating ${jobs.length} line(s), primary model ${MODEL_PRIMARY} ──`,
    );

    for (let i = 0; i < jobs.length; i++) {
      const [key, personaId, text] = jobs[i];
      const outPath = join(audioDir, `${key}.mp3`);
      const idx = `[${i + 1}/${jobs.length}]`;

      if (!force && (await exists(outPath))) {
        console.log(`${idx} skip (exists): ${sceneId}/${key}.mp3`);
        continue;
      }

      console.log(`${idx} ${sceneId}/${key}`);
      console.log(`      ${text}`);

      try {
        const used = await synthesizeWithFallback({
          apiKey,
          voiceId: VOICE_IDS[personaId],
          text,
          outPath,
        });
        console.log(`      → ${sceneId}/${key}.mp3  ✓ (${used})`);
      } catch (e) {
        console.error(`      ✗ ${e.message}`);
      }

      // Gentle pacing to avoid rate limits
      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(`✓ scene ${sceneId} done → ${audioDir}`);
  }

  console.log('\n→ Next: upload mp3s to S3');
  for (const sceneId of sceneIds) {
    console.log(
      `   aws s3 sync public/audio/${sceneId}/ s3://miever/static/caster-ai/audio/${sceneId}/ --acl public-read`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
