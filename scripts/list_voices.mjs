#!/usr/bin/env node
/**
 * List all voices accessible to the current ElevenLabs account.
 * Use this to find voice IDs that work for free-tier API calls.
 *
 *   export ELEVENLABS_API_KEY=sk_xxxxxxxxxxxx
 *   node scripts/list_voices.mjs
 */

const apiKey = process.env.ELEVENLABS_API_KEY;
if (!apiKey) {
  console.error('✗ set ELEVENLABS_API_KEY first');
  process.exit(1);
}

const resp = await fetch('https://api.elevenlabs.io/v1/voices', {
  headers: { 'xi-api-key': apiKey },
});
if (!resp.ok) {
  console.error(`✗ HTTP ${resp.status}:`, await resp.text());
  process.exit(1);
}

const { voices } = await resp.json();
console.log(`\n  ${voices.length} voice(s) in your account:\n`);

const pad = (s, n) => String(s ?? '').padEnd(n);
console.log(
  `  ${pad('voice_id', 22)} ${pad('name', 16)} ${pad('gender', 8)} ${pad('age', 14)} ${pad('accent', 12)} category`,
);
console.log('  ' + '─'.repeat(100));
for (const v of voices) {
  const L = v.labels || {};
  console.log(
    `  ${pad(v.voice_id, 22)} ${pad(v.name, 16)} ${pad(L.gender, 8)} ${pad(L.age, 14)} ${pad(L.accent, 12)} ${v.category || ''}`,
  );
}
console.log('\n  ↑ Pick 4 IDs and paste into VOICE_IDS in scripts/gen_voices_elevenlabs.mjs\n');
