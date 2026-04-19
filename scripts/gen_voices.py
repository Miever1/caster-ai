#!/usr/bin/env python3
"""
Generate per-persona voice lines using IndexTTS.

Pipeline:
    (speaker reference WAV  +  Chinese quote  +  emotion prompt)
          ──── IndexTTS ───▶  public/audio/{persona_id}_{event_id}.mp3

Setup (one-time):
    1. git clone https://github.com/index-tts/index-tts
       cd index-tts && pip install -e .
    2. Download checkpoints per IndexTTS README into ./checkpoints
    3. Drop 4 reference voice clips (5–10s each) into public/voices/:
         public/voices/ref_horror_fan.wav      (Ava — young woman, textured)
         public/voices/ref_jumpy_newcomer.wav  (Kai — young male, nervous)
         public/voices/ref_veteran.wav         (Riz — middle-aged male, low)
         public/voices/ref_lore_hunter.wav     (Nyx — androgynous, breathy)

Run:
    python scripts/gen_voices.py
    # regenerate a single line:
    python scripts/gen_voices.py --only horror_fan_e3
    # force regenerate everything:
    python scripts/gen_voices.py --force
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOICES_DIR = ROOT / "public" / "voices"
AUDIO_DIR = ROOT / "public" / "audio"
DEFAULT_CHECKPOINTS = ROOT / "checkpoints"

PERSONAS = ["horror_fan", "jumpy_newcomer", "veteran", "lore_hunter"]

# ──────────────────────────────────────────────────────────────────────
# Reactions — mirrors the sceneEvents array in src/App.tsx.
# Keep in sync if you change the UI copy.
# ──────────────────────────────────────────────────────────────────────
REACTIONS: dict[str, dict[str, tuple[str, str]]] = {
    "e1": {  # 00:05 · Door reveal
        "horror_fan":     ("这声吱呀的时机太到位了，有东西要来了。", "anticipating"),
        "jumpy_newcomer": ("不太妙，这里怎么这么黑。",               "anxious"),
        "veteran":        ("吱呀门加闪烁灯，看过一百次了。",         "bored"),
        "lore_hunter":    ("墙上那个是不是某种符号？",               "curious"),
    },
    "e2": {  # 00:12 · Handwritten note
        "horror_fan":     ("好吧，剧情环节。可以，但赶紧给回报。", "patient"),
        "jumpy_newcomer": ("终于可以读字了，能喘口气。",           "relieved"),
        "veteran":        ("看看这段文字值不值得。",               "evaluating"),
        "lore_hunter":    ("终于来了，我就是为这个买的游戏。",     "absorbed"),
    },
    "e3": {  # 00:18 · Jump scare (PEAK)
        "horror_fan":     ("漂亮！这才叫有铺垫的惊吓。",       "excited"),
        "jumpy_newcomer": ("不玩了，今晚不玩了。",             "overwhelmed"),
        "veteran":        ("没铺垫没音效，廉价。",             "annoyed"),
        "lore_hunter":    ("等等——笔记我还没读完——",        "interrupted"),
    },
    "e4": {  # 00:26 · Chase sequence
        "horror_fan":     ("这就是我想要的游戏。",               "invested"),
        "jumpy_newcomer": ("我只想让它停下来。",                 "detached"),
        "veteran":        ("套路化追逐戏，没有环境亮点。",       "detached"),
        "lore_hunter":    ("我正在错过好多剧情。",               "frustrated"),
    },
}

# ──────────────────────────────────────────────────────────────────────
# Emotion prompts — short descriptive Chinese phrases IndexTTS-2 can
# condition on. Tune these if a persona sounds off.
# ──────────────────────────────────────────────────────────────────────
EMOTION_PROMPTS: dict[str, str] = {
    "neutral":      "中性语气，平稳自然",
    "anticipating": "好奇期待，语调轻微上扬，有悬念感",
    "anxious":      "焦虑不安，语速稍快，气息浅，带紧张",
    "curious":      "好奇询问，语调上扬，柔和",
    "bored":        "兴致平平，语速偏慢，冷淡厌倦",
    "patient":      "耐心平静，语速中等，略带保留",
    "relieved":     "松一口气，语调放松，带轻微叹气",
    "evaluating":   "审视冷静，语速稳，带挑剔观察感",
    "absorbed":     "专注沉浸，低语慢速，带满足",
    "excited":      "兴奋激昂，语速加快，音调上扬，有爆发力和赞叹",
    "overwhelmed":  "崩溃恐惧，声音颤抖，语速不稳，带哭腔和退缩",
    "annoyed":      "不满讽刺，平板低沉，语尾下坠",
    "interrupted":  "惊讶被打断，语速突然加快，带不悦和中断感",
    "invested":     "投入满意，语调坚定，带笃定感",
    "detached":     "麻木脱离，平淡无起伏，语速缓慢",
    "frustrated":   "郁闷懊恼，语调下沉，带叹息",
}

# Per-emotion alpha for IndexTTS-2 emo_alpha (intensity 0–1)
EMOTION_ALPHA: dict[str, float] = {
    "neutral":      0.2,
    "anticipating": 0.6,
    "anxious":      0.7,
    "curious":      0.5,
    "bored":        0.5,
    "patient":      0.4,
    "relieved":     0.5,
    "evaluating":   0.5,
    "absorbed":     0.6,
    "excited":      0.9,
    "overwhelmed":  0.9,
    "annoyed":      0.7,
    "interrupted":  0.8,
    "invested":     0.7,
    "detached":     0.6,
    "frustrated":   0.7,
}


# ──────────────────────────────────────────────────────────────────────
# TTS loader — tries IndexTTS-2 first (emotion-aware), falls back to 1.x
# ──────────────────────────────────────────────────────────────────────
def load_tts(checkpoints: Path):
    try:
        from indextts.infer_v2 import IndexTTS2  # type: ignore
        print("✓ using IndexTTS-2 (emotion control via text prompt)")
        tts = IndexTTS2(
            cfg_path=str(checkpoints / "config.yaml"),
            model_dir=str(checkpoints),
        )
        return tts, "v2"
    except Exception as e:
        print(f"  (IndexTTS-2 unavailable: {e})")

    try:
        from indextts.infer import IndexTTS  # type: ignore
        print("✓ using IndexTTS-1.x (no emotion prompt — delivery will be flatter)")
        tts = IndexTTS(
            cfg_path=str(checkpoints / "config.yaml"),
            model_dir=str(checkpoints),
        )
        return tts, "v1"
    except Exception as e:
        print(f"✗ no IndexTTS installation found: {e}", file=sys.stderr)
        print("  → pip install -e . inside the index-tts repo", file=sys.stderr)
        sys.exit(1)


def synthesize(tts, version, ref_wav: Path, text: str, emotion: str, out_path: Path) -> None:
    emo_prompt = EMOTION_PROMPTS.get(emotion, "")
    emo_alpha = EMOTION_ALPHA.get(emotion, 0.6)

    if version == "v2":
        tts.infer(
            spk_audio_prompt=str(ref_wav),
            text=text,
            emo_text=emo_prompt,
            emo_alpha=emo_alpha,
            output_path=str(out_path),
        )
    else:  # v1
        tts.infer(
            audio_prompt=str(ref_wav),
            text=text,
            output_path=str(out_path),
        )


# ──────────────────────────────────────────────────────────────────────
# Main
# ──────────────────────────────────────────────────────────────────────
def main() -> None:
    ap = argparse.ArgumentParser(description="Generate CasterAI persona voice lines.")
    ap.add_argument("--checkpoints", type=Path, default=DEFAULT_CHECKPOINTS,
                    help="path to IndexTTS checkpoints directory")
    ap.add_argument("--only", type=str, default=None,
                    help="regenerate just one key, e.g. horror_fan_e3")
    ap.add_argument("--force", action="store_true",
                    help="overwrite existing mp3 files")
    args = ap.parse_args()

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    VOICES_DIR.mkdir(parents=True, exist_ok=True)

    # Check reference voices exist
    missing = [p for p in PERSONAS if not (VOICES_DIR / f"ref_{p}.wav").exists()]
    if missing:
        print("✗ missing reference voices in public/voices/:")
        for p in missing:
            print(f"    ref_{p}.wav")
        print("\nSee public/voices/README.md for what each one should sound like.")
        sys.exit(1)

    tts, version = load_tts(args.checkpoints)

    # Build work list
    jobs = []
    for event_id, per_persona in REACTIONS.items():
        for persona_id, (text, emotion) in per_persona.items():
            key = f"{persona_id}_{event_id}"
            if args.only and args.only != key:
                continue
            jobs.append((key, persona_id, event_id, text, emotion))

    if not jobs:
        print(f"✗ no matching job for --only={args.only}")
        sys.exit(1)

    for i, (key, persona_id, event_id, text, emotion) in enumerate(jobs, 1):
        out = AUDIO_DIR / f"{key}.mp3"
        if out.exists() and not args.force:
            print(f"[{i}/{len(jobs)}] skip (exists): {out.name}")
            continue
        ref = VOICES_DIR / f"ref_{persona_id}.wav"
        print(f"[{i}/{len(jobs)}] {key} · emotion={emotion}")
        print(f"          \"{text}\"")
        synthesize(tts, version, ref, text, emotion, out)
        print(f"          → {out}")

    print(f"\n✓ done · {AUDIO_DIR}")


if __name__ == "__main__":
    main()
