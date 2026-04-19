#!/usr/bin/env python3
"""
Generate the 16 persona voice lines via the ElevenLabs API.

Setup (one-time, ~5 min):
    1. Sign up at https://elevenlabs.io (free, no credit card)
    2. Profile menu → API Keys → "Create API key" → copy it
    3. Voices tab → pick 4 voices (preview with the play button),
       click each and copy its Voice ID
    4. Fill in VOICE_IDS below
    5. Export your key:
           export ELEVENLABS_API_KEY=sk_xxxxxxxxxxxx

Run:
    # install one dep
    pip install requests

    # generate all 16
    python scripts/gen_voices_elevenlabs.py

    # regenerate a single file (e.g. if delivery was off)
    python scripts/gen_voices_elevenlabs.py --only horror_fan_e3

    # force-overwrite existing mp3s
    python scripts/gen_voices_elevenlabs.py --force

Cost: ~560 characters total. Free tier = 10,000 chars/mo, so $0.
If you burn that: pay-as-you-go is $0.10/1K chars ≈ $0.056 for all 16.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

try:
    import requests
except ImportError:
    print("✗ pip install requests", file=sys.stderr)
    sys.exit(1)


ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
API_BASE = "https://api.elevenlabs.io/v1"

# ──────────────────────────────────────────────────────────────────────
# Voice assignment — fill these in from your ElevenLabs Voices page.
# Each persona gets ONE voice, used across all 4 event reactions.
#
# Defaults below are public preset voice IDs that should work on every
# account (Rachel, Josh, Daniel, Elli). Replace with whatever you
# preview and like better.
# ──────────────────────────────────────────────────────────────────────
VOICE_IDS: dict[str, str] = {
    "horror_fan":     "21m00Tcm4TlvDq8ikWAM",  # Rachel — young adult female
    "jumpy_newcomer": "TxGEqnHWrfWFTfGW9XjX",  # Josh — young male
    "veteran":        "onwK4e9ZLuTAKqWW03F9",  # Daniel — middle-aged male
    "lore_hunter":    "MF3mGyEYCl7XYWbV9V6O",  # Elli — soft female
}

# Model to use. "eleven_v3" supports [emotion] audio tags inside the text.
# If v3 isn't available on your tier, fall back to "eleven_multilingual_v2".
MODEL_ID = "eleven_v3"

# ──────────────────────────────────────────────────────────────────────
# The 16 lines. Key = output filename (without .mp3).
# Text includes emotion tags — leave them in, the v3 model consumes them.
# ──────────────────────────────────────────────────────────────────────
LINES: list[tuple[str, str, str]] = [
    # (filename_key, persona_id, text)
    ("horror_fan_e1",     "horror_fan",     "[curious] That creak is timed perfectly. Something's coming."),
    ("horror_fan_e2",     "horror_fan",     "[patient] Okay, lore drop. Fine — but pay it off soon."),
    ("horror_fan_e3",     "horror_fan",     "[excited, loud] YES! That's how you earn a scare!"),
    ("horror_fan_e4",     "horror_fan",     "[satisfied] This is exactly the game I wanted."),

    ("jumpy_newcomer_e1", "jumpy_newcomer", "[nervous] I don't like this. Why's it so dark in here?"),
    ("jumpy_newcomer_e2", "jumpy_newcomer", "[relieved, sighs] Oh good, reading time. I can finally breathe."),
    ("jumpy_newcomer_e3", "jumpy_newcomer", "[panicked, shaky] I'm done. I'm closing the game. Not tonight."),
    ("jumpy_newcomer_e4", "jumpy_newcomer", "[defeated, numb] I just want it to stop."),

    ("veteran_e1",        "veteran",        "[bored] Creaking door, flickering light. Seen it a hundred times."),
    ("veteran_e2",        "veteran",        "[thoughtful] Let's see if this writing actually earns anything."),
    ("veteran_e3",        "veteran",        "[annoyed, flat] No foreshadowing. No audio cue. Cheap."),
    ("veteran_e4",        "veteran",        "[dry, bored] Generic chase sequence. No environmental hook."),

    ("lore_hunter_e1",    "lore_hunter",    "[curious, soft] Is that a symbol on the wall back there?"),
    ("lore_hunter_e2",    "lore_hunter",    "[absorbed, quiet] Finally. This is why I bought the game."),
    ("lore_hunter_e3",    "lore_hunter",    "[startled, frustrated] Wait — I wasn't done reading—"),
    ("lore_hunter_e4",    "lore_hunter",    "[frustrated] I'm losing so much narrative right now."),
]


def synthesize(api_key: str, voice_id: str, text: str, out_path: Path) -> None:
    """Call ElevenLabs TTS API and write mp3 to out_path."""
    url = f"{API_BASE}/text-to-speech/{voice_id}"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
    }
    payload = {
        "text": text,
        "model_id": MODEL_ID,
        "voice_settings": {
            "stability": 0.4,          # lower = more emotional variation
            "similarity_boost": 0.75,  # keep voice recognizable
            "style": 0.55,             # more stylistic range
            "use_speaker_boost": True,
        },
    }
    resp = requests.post(url, headers=headers, json=payload, timeout=60)
    if resp.status_code == 401:
        print("✗ 401 Unauthorized — bad API key.", file=sys.stderr)
        sys.exit(1)
    if resp.status_code == 422:
        # Model may not be available; try multilingual v2 as a fallback.
        print(f"  (v3 rejected: {resp.text[:100]}) → retrying on eleven_multilingual_v2")
        payload["model_id"] = "eleven_multilingual_v2"
        resp = requests.post(url, headers=headers, json=payload, timeout=60)
    resp.raise_for_status()
    out_path.write_bytes(resp.content)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="regenerate just one line key, e.g. horror_fan_e3")
    ap.add_argument("--force", action="store_true", help="overwrite existing mp3s")
    args = ap.parse_args()

    api_key = os.environ.get("ELEVENLABS_API_KEY")
    if not api_key:
        print(
            "✗ set ELEVENLABS_API_KEY in your shell:\n"
            "    export ELEVENLABS_API_KEY=sk_xxxxxxxxxxxx",
            file=sys.stderr,
        )
        sys.exit(1)

    # Check voice IDs look filled in
    for persona, vid in VOICE_IDS.items():
        if not vid or vid.startswith("<"):
            print(f"✗ VOICE_IDS[{persona!r}] is not set — edit this script.", file=sys.stderr)
            sys.exit(1)

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    jobs = [j for j in LINES if not args.only or j[0] == args.only]
    if not jobs:
        print(f"✗ no line matches --only={args.only}", file=sys.stderr)
        sys.exit(1)

    print(f"→ generating {len(jobs)} line(s) via {MODEL_ID}")
    for i, (key, persona_id, text) in enumerate(jobs, 1):
        out = AUDIO_DIR / f"{key}.mp3"
        if out.exists() and not args.force:
            print(f"[{i}/{len(jobs)}] skip (exists): {out.name}")
            continue
        print(f"[{i}/{len(jobs)}] {key}")
        print(f"           {text}")
        try:
            synthesize(api_key, VOICE_IDS[persona_id], text, out)
            print(f"           → {out.name}  ✓")
        except requests.HTTPError as e:
            print(f"           ✗ {e} · {e.response.text[:200]}", file=sys.stderr)
        # Gentle pacing so we don't hit rate limits
        time.sleep(0.3)

    print(f"\n✓ done → {AUDIO_DIR}")


if __name__ == "__main__":
    main()
