# Generated persona voice lines

This folder holds IndexTTS-generated mp3s, one per
`(persona × scene event)` pair. The app loads them at runtime as
`/audio/{persona_id}_{event_id}.mp3`.

## Files expected

```
horror_fan_e1.mp3      jumpy_newcomer_e1.mp3     veteran_e1.mp3     lore_hunter_e1.mp3
horror_fan_e2.mp3      jumpy_newcomer_e2.mp3     veteran_e2.mp3     lore_hunter_e2.mp3
horror_fan_e3.mp3      jumpy_newcomer_e3.mp3     veteran_e3.mp3     lore_hunter_e3.mp3
horror_fan_e4.mp3      jumpy_newcomer_e4.mp3     veteran_e4.mp3     lore_hunter_e4.mp3
```

16 files total. Each is 1–3 seconds long; the whole folder is
typically under 2 MB.

## How to generate

```
# inside the project root
python scripts/gen_voices.py

# regenerate one line
python scripts/gen_voices.py --only horror_fan_e3

# force-overwrite everything
python scripts/gen_voices.py --force
```

See `scripts/gen_voices.py` for the emotion prompt table and the
speaker reference files it expects in `public/voices/`.

## Missing files are OK

The app silently falls back to "no audio" if an mp3 is missing, so you
can develop the UI before the TTS pipeline is wired up — the speaker
buttons just won't make sound.
