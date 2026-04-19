#!/usr/bin/env node
/**
 * Use GPT to generate the design review (verdict, summary, findings)
 * from the per-persona reaction data.
 *
 * Input:  REACTIONS_INPUT below — paste from gen_reactions_openai.mjs
 *         output, or hand-author. Or just import the sceneEvents JSON
 *         from a generated_scenes.txt run.
 * Output: scripts/generated_findings.txt — contains the
 *         designFindings + designSummary blocks ready to paste into App.tsx.
 *
 * Setup:
 *   1. https://platform.openai.com/api-keys → Create new secret key
 *   2. export OPENAI_API_KEY=sk-proj-xxxxxxxxxxxx
 *   3. Edit REACTIONS_INPUT below to match your current scene data
 *   4. node scripts/gen_findings_openai.mjs
 *
 * Cost: gpt-4o-mini ~$0.005 per run. Negligible.
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(__filename), '..');

const MODEL = 'gpt-4o-mini'; // 'gpt-4o' for higher quality

// ──────────────────────────────────────────────────────────────────────
// EDIT THIS BLOCK to match your current sceneEvents in src/App.tsx.
// Each event needs the 4 personas' engagement scores and one-line
// reaction summary, plus the time and event_type.
// ──────────────────────────────────────────────────────────────────────
const REACTIONS_INPUT = {
  video_id: 'the_maid_clip_01',
  duration_sec: 58,
  events: [
    {
      id: 'e1',
      time: 0,
      event_type: 'exploration',
      title: 'Dark Corridor',
      reactions: {
        experienced: { engagement: 65, quote: 'Dark corridor, handheld flashlight. Textbook opening.' },
        beginner:    { engagement: 45, quote: "Oh no, it's so dark, I really don't like this." },
        talkative:   { engagement: 86, quote: "Alright chat, into the spooky hallway we go — fresh flashlight batteries, let's do this." },
        detached:    { engagement: 38, quote: 'Dark hallway.' },
      },
    },
    {
      id: 'e2',
      time: 5,
      event_type: 'tension',
      title: 'Heartbeat Rising',
      reactions: {
        experienced: { engagement: 78, quote: "There's the heartbeat audio. Twenty seconds till something jumps. Watch." },
        beginner:    { engagement: 52, quote: "Why is the heartbeat so LOUD? That's not my heart, right?" },
        talkative:   { engagement: 90, quote: "Heartbeat's kicking in, classic horror move — we're cooked." },
        detached:    { engagement: 42, quote: 'Heartbeat. Loud.' },
      },
    },
    {
      id: 'e3',
      time: 25,
      event_type: 'encounter',
      title: 'Figure on the Bed',
      reactions: {
        experienced: { engagement: 85, quote: "Classic still figure. She'll either stay still or move when we look away." },
        beginner:    { engagement: 28, quote: "Is that a person?! Don't approach, don't approach!" },
        talkative:   { engagement: 95, quote: "Oh hello, lady on the bed — chat, do we say hi, we're saying hi." },
        detached:    { engagement: 50, quote: "Someone's on the bed." },
      },
    },
    {
      id: 'e4',
      time: 40,
      event_type: 'jump_scare',
      title: 'The Jump',
      is_peak: true,
      reactions: {
        experienced: { engagement: 90, quote: 'Ha. The still figure was the decoy. Well-played misdirect.' },
        beginner:    { engagement: 12, quote: "AHHH NO NO NO that's too much, that's way too much!" },
        talkative:   { engagement: 98, quote: "OH MY GOD WHAT WAS THAT — chat CHAT did you see that?!" },
        detached:    { engagement: 54, quote: 'Oh. That happened.' },
      },
    },
    {
      id: 'e5',
      time: 46,
      event_type: 'reaction',
      title: 'Sounds in the Dark',
      reactions: {
        experienced: { engagement: 75, quote: 'Blackout with audio. Cheaper to render, way more effective. Smart.' },
        beginner:    { engagement: 22, quote: "What's happening I can't see anything, please please please be over." },
        talkative:   { engagement: 92, quote: "Annnnd we're black-screened — death transition? Cutscene? Someone tell me." },
        detached:    { engagement: 48, quote: "Black screen. Sound's still going." },
      },
    },
    {
      id: 'e6',
      time: 51,
      event_type: 'resolution',
      title: 'Silence',
      reactions: {
        experienced: { engagement: 72, quote: "Ending on complete silence. Bold. I'd hold it one more second honestly." },
        beginner:    { engagement: 36, quote: "Is it... is it over? Can I breathe? I need a minute." },
        talkative:   { engagement: 82, quote: 'And scene? Just like that? Kind of bold, kind of broken — chat, hit the bell.' },
        detached:    { engagement: 44, quote: 'Done.' },
      },
    },
  ],
};

const PERSONA_ARCHETYPES = {
  experienced: 'Analytical Veteran — pattern-savvy, dry, sarcastic, predicts mechanics',
  beginner: 'Fearful Newcomer — easily scared, reactive, talks to self under stress',
  talkative: 'Streamer — constant commentary, addresses chat, humor under tension',
  detached: 'Flat Observer — minimal reaction, short sentences, calm even at peaks',
};

// ──────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a senior game design consultant analyzing a synthetic playtesting result.

Four player personas watched the same scene and produced engagement scores (0–100) plus inner-monologue quotes at each beat. Your job is to translate this data into actionable design feedback.

PERSONAS:
- experienced: ${PERSONA_ARCHETYPES.experienced}
- beginner:    ${PERSONA_ARCHETYPES.beginner}
- talkative:   ${PERSONA_ARCHETYPES.talkative}
- detached:    ${PERSONA_ARCHETYPES.detached}

PRINCIPLES:
1. Focus on design craft and emotional range, NOT player retention or churn prediction.
2. The four personas are different types of players, all valid. The goal is producing distinct emotional outputs at peak moments — not getting all four to agree.
3. A wide spread at a focal moment is GOOD — it means the scene is doing emotional work for different audiences.
4. Discuss pacing, misdirects, narrative beats, audio choices, accessibility — concrete things designers can act on.
5. Avoid generic advice. Tie every finding to a specific timestamp and the data shown.

OUTPUT (JSON, strict schema):
- verdict: ONE punchy sentence summarizing what the scene is doing
- summary: 2–4 sentences of insight, written for a senior game designer to skim
- dominant_persona: which persona is most engaged on average ('experienced' | 'beginner' | 'talkative' | 'detached')
- highest_spread_at: timestamp string "MM:SS" of the moment with widest cross-persona engagement spread
- cross_persona_spread: integer 0–100, the max-min engagement gap at that moment
- findings: array of 3–4 findings, each with:
   - severity: 'high' | 'medium' | 'info'  (high = action needed; info = working as intended)
   - title: short headline (≤ 12 words), specific to the data
   - body: 1–3 sentences citing concrete numbers and quotes
   - fix: actionable design recommendation (2 sentences max), or "No action needed" for info-level
   - affected: array of persona IDs this finding concerns
   - time_sec: integer seconds, the most relevant timestamp

CRITICAL: Tie the body and fix to the actual data. Cite engagement numbers, name the quote that drove your read, point to specific seconds.`;

const schema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'verdict',
    'summary',
    'dominant_persona',
    'highest_spread_at',
    'cross_persona_spread',
    'findings',
  ],
  properties: {
    verdict: { type: 'string' },
    summary: { type: 'string' },
    dominant_persona: {
      type: 'string',
      enum: ['experienced', 'beginner', 'talkative', 'detached'],
    },
    highest_spread_at: { type: 'string' },
    cross_persona_spread: { type: 'integer', minimum: 0, maximum: 100 },
    findings: {
      type: 'array',
      minItems: 3,
      maxItems: 4,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'title', 'body', 'fix', 'affected', 'time_sec'],
        properties: {
          severity: { type: 'string', enum: ['high', 'medium', 'info'] },
          title: { type: 'string' },
          body: { type: 'string' },
          fix: { type: 'string' },
          affected: {
            type: 'array',
            minItems: 1,
            maxItems: 4,
            items: {
              type: 'string',
              enum: ['experienced', 'beginner', 'talkative', 'detached'],
            },
          },
          time_sec: { type: 'integer', minimum: 0 },
        },
      },
    },
  },
};

async function callOpenAI(apiKey) {
  const userPrompt = `Clip: "${REACTIONS_INPUT.video_id}" · ${REACTIONS_INPUT.duration_sec}s · ${REACTIONS_INPUT.events.length} beats

Per-beat persona reactions:

${REACTIONS_INPUT.events
  .map(
    (ev) => `[${ev.time}s · ${ev.event_type}${ev.is_peak ? ' · PEAK' : ''}] ${ev.title}
  experienced [${ev.reactions.experienced.engagement}/100]: "${ev.reactions.experienced.quote}"
  beginner    [${ev.reactions.beginner.engagement}/100]: "${ev.reactions.beginner.quote}"
  talkative   [${ev.reactions.talkative.engagement}/100]: "${ev.reactions.talkative.quote}"
  detached    [${ev.reactions.detached.engagement}/100]: "${ev.reactions.detached.quote}"`,
  )
  .join('\n\n')}

Produce: verdict, summary, dominant_persona, highest_spread_at, cross_persona_spread, and 3–4 findings with severity / title / body / fix / affected / time_sec.`;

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
        json_schema: { name: 'design_review', strict: true, schema },
      },
      temperature: 0.7,
    }),
  });

  if (!resp.ok) {
    throw new Error(
      `OpenAI HTTP ${resp.status}: ${(await resp.text()).slice(0, 400)}`,
    );
  }
  return JSON.parse((await resp.json()).choices[0].message.content);
}

function formatFindingsTS(ai) {
  const items = ai.findings
    .map(
      (f, i) => `  {
    id: 'f${i + 1}',
    severity: ${JSON.stringify(f.severity)},
    title: ${JSON.stringify(f.title)},
    body:
      ${JSON.stringify(f.body)},
    fix: ${JSON.stringify(f.fix)},
    affected: ${JSON.stringify(f.affected)},
    timeSec: ${f.time_sec},
  },`,
    )
    .join('\n');
  return `const designFindings: DesignFinding[] = [
${items}
];`;
}

function formatSummaryTS(ai) {
  return `const designSummary = {
  verdict: ${JSON.stringify(ai.verdict)},
  summary:
    ${JSON.stringify(ai.summary)},
  dominantPersona: ${JSON.stringify(ai.dominant_persona)} as PersonaId,
  highestSpreadAt: ${JSON.stringify(ai.highest_spread_at)},
  crossPersonaSpread: ${ai.cross_persona_spread},
};`;
}

async function main() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('✗ OPENAI_API_KEY not set');
    console.error('  export OPENAI_API_KEY=sk-proj-xxxxxxxxxxxx');
    process.exit(1);
  }

  console.log(
    `→ generating design review for "${REACTIONS_INPUT.video_id}" · model ${MODEL}\n`,
  );

  const ai = await callOpenAI(apiKey);

  console.log('VERDICT');
  console.log(`  ${ai.verdict}\n`);
  console.log('SUMMARY');
  console.log(`  ${ai.summary}\n`);
  console.log(
    `Dominant: ${ai.dominant_persona} · Widest spread: ${ai.cross_persona_spread} pts at ${ai.highest_spread_at}\n`,
  );
  console.log('FINDINGS');
  for (const f of ai.findings) {
    console.log(
      `  [${f.severity.padEnd(6)}] @ ${String(f.time_sec).padStart(2, '0')}s · ${f.title}`,
    );
    console.log(`           body: ${f.body}`);
    console.log(`           fix:  ${f.fix}`);
    console.log(`           affected: ${f.affected.join(', ')}\n`);
  }

  const header = `// ═══════════════════════════════════════════════════════════════════
// Auto-generated by scripts/gen_findings_openai.mjs
// Clip: ${REACTIONS_INPUT.video_id}
// Model: ${MODEL}
// Generated: ${new Date().toISOString()}
// ═══════════════════════════════════════════════════════════════════

// ── PASTE THIS INTO src/App.tsx (replace existing designFindings) ──

${formatFindingsTS(ai)}

// ── PASTE THIS INTO src/App.tsx (replace existing designSummary) ──

${formatSummaryTS(ai)}
`;

  await mkdir(join(ROOT, 'scripts'), { recursive: true });
  const outPath = join(ROOT, 'scripts', 'generated_findings.txt');
  await writeFile(outPath, header);
  console.log(`✓ wrote ${outPath}`);
  console.log('\nNext: paste the two blocks into src/App.tsx.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
