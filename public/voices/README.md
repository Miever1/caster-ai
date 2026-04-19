# Persona reference voices

Drop four reference audio clips in this folder before running
`python scripts/gen_voices.py`.

Each clip should be **5–10 seconds**, clean recording, `.wav` format.
IndexTTS will clone the voice characteristics (timbre, age, accent,
breathiness) from these, so pick references whose natural delivery
already matches the persona's vibe — the emotion is layered on top at
generation time via a prompt.

## Files needed

| Filename                        | Persona            | Target voice                                     |
| ------------------------------- | ------------------ | ------------------------------------------------ |
| `ref_horror_fan.wav`            | **Ava** (恐怖爱好者)  | 年轻女性，音色略沙哑，有张力，像游戏主播      |
| `ref_jumpy_newcomer.wav`        | **Kai** (胆小新手)    | 年轻男性，音调偏高，语气里带点紧张              |
| `ref_veteran.wav`               | **Riz** (老油条)      | 中年男性，低沉，慢，像 podcast 里懒懒那种声线    |
| `ref_lore_hunter.wav`           | **Nyx** (剧情党)      | 中性或女声，气声多，像读 audiobook 的声音       |

## Where to get reference audio

- Read a short paragraph into your phone's voice memo app in the target
  vibe, export as `.wav`.
- Or pull a 5–10s clip from an open-license voice dataset (e.g.
  [CommonVoice](https://commonvoice.mozilla.org), LibriVox).
- Avoid background music/noise — it contaminates the cloning.

## Don't commit the wavs

This folder is fine to keep local. Add it to `.gitignore` if you don't
want to ship reference audio with the repo:

```
# .gitignore
public/voices/*.wav
```

The generated `public/audio/*.mp3` files, on the other hand, are what
the app actually plays — commit those once they sound right.
