import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Playback for per-persona voice lines.
 *
 * Two modes:
 *   - mock=false (default): loads /audio/{sceneId}/{personaId}_{eventId}.mp3
 *   - mock=true: uses the browser's built-in Web Speech API to speak
 *     the quote text. Delivery is robotic; use real mp3s for demos.
 */

type PersonaId = 'experienced' | 'beginner' | 'talkative' | 'detached';

// Persona voice mp3s are served from S3. Put them in the same folder as
// the video to keep the asset layout flat.
const AUDIO_BASE =
  'https://miever.s3.ap-east-1.amazonaws.com/static/caster-ai/audio';

const PERSONA_ORDER: PersonaId[] = [
  'experienced',
  'beginner',
  'talkative',
  'detached',
];

// Stereo pan per persona (for real-audio mode)
const PAN_MAP: Record<PersonaId, number> = {
  experienced: -0.6, // calm, wide-left
  beginner: -0.25, // anxious, inside-left
  talkative: 0.25, // streamer, inside-right
  detached: 0.6, // flat, wide-right
};

// Per-persona pitch/rate when falling back to Web Speech API.
// The real ElevenLabs mp3s carry their own character — this is just
// for the mock fallback so four personas still sound different.
const MOCK_VOICE_PARAMS: Record<PersonaId, { pitch: number; rate: number }> = {
  experienced: { pitch: 0.7, rate: 0.95 }, // analytical — low, unhurried
  beginner: { pitch: 1.35, rate: 1.18 }, // panic — high, fast
  talkative: { pitch: 1.1, rate: 1.2 }, // streamer — bright, fast
  detached: { pitch: 0.85, rate: 0.88 }, // flat — low, slow, monotone
};

// Voice-name preferences per persona (matched loosely against installed voices)
const VOICE_PATTERNS: Record<PersonaId, RegExp[]> = {
  experienced: [
    /brian|george|daniel|thomas|antoni|bill|male/i,
  ],
  beginner: [
    /laura|jessica|bella|sarah|female|woman/i,
  ],
  talkative: [
    /liam|adam|josh|charlie|harry|male|man/i,
  ],
  detached: [
    /river|callum|chris|eric|will|neutral|male/i,
  ],
};

function pickVoice(
  personaId: PersonaId,
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = en.length ? en : voices;

  for (const pattern of VOICE_PATTERNS[personaId]) {
    const match = pool.find((v) => pattern.test(v.name));
    if (match) return match;
  }
  const idx = PERSONA_ORDER.indexOf(personaId);
  return pool[idx % pool.length] ?? null;
}

interface UsePersonaVoiceArgs {
  /** Namespaces audio files and dedup keys. Required for multi-clip demos. */
  sceneId: string;
  currentEventId: string | null;
  focused: PersonaId | null;
  muted: boolean;
  /** True only while the video is actually playing (not paused, not scanning). */
  playing: boolean;
  autoPlayOnFocus?: boolean;
  mock?: boolean;
  mockDurationMs?: number;
  getText?: (personaId: PersonaId, eventId: string) => string | null;
}

export function usePersonaVoice({
  sceneId,
  currentEventId,
  focused,
  muted,
  playing,
  autoPlayOnFocus = true,
  mock = false,
  mockDurationMs = 2600,
  getText,
}: UsePersonaVoiceArgs) {
  const ctxRef = useRef<AudioContext | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const mockTimerRef = useRef<number | null>(null);
  const lastAutoKeyRef = useRef<string | null>(null);
  const [playingId, setPlayingId] = useState<PersonaId | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const sync = () => setVoices(window.speechSynthesis.getVoices());
    sync();
    window.speechSynthesis.addEventListener('voiceschanged', sync);
    return () =>
      window.speechSynthesis.removeEventListener('voiceschanged', sync);
  }, []);

  const getCtx = useCallback((): AudioContext | null => {
    if (!ctxRef.current) {
      const Ctor =
        (window as unknown as { AudioContext?: typeof AudioContext })
          .AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctor) ctxRef.current = new Ctor();
    }
    return ctxRef.current;
  }, []);

  const stop = useCallback(() => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.src = '';
      currentAudioRef.current = null;
    }
    if (mockTimerRef.current !== null) {
      window.clearTimeout(mockTimerRef.current);
      mockTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingId(null);
  }, []);

  const play = useCallback(
    (personaId: PersonaId, eventId: string, text?: string) => {
      stop();
      // Mark this (scene, persona, event) triple as "already handled" so the
      // auto-play useEffect won't fire a second time for the same triple when
      // React re-renders after focus changes. Scene is in the key so the same
      // persona-event pair in a different clip is treated as distinct.
      lastAutoKeyRef.current = `${sceneId}-${personaId}-${eventId}`;

      if (mock) {
        setPlayingId(personaId);

        const clear = () => {
          setPlayingId(null);
          if (mockTimerRef.current !== null) {
            window.clearTimeout(mockTimerRef.current);
            mockTimerRef.current = null;
          }
        };

        const spoken =
          text &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window;

        if (spoken) {
          const u = new SpeechSynthesisUtterance(text);
          const params = MOCK_VOICE_PARAMS[personaId];
          u.pitch = params.pitch;
          u.rate = params.rate;
          u.volume = 0.95;
          u.lang = 'en-US';
          const picked = pickVoice(personaId, voices);
          if (picked) u.voice = picked;
          u.onend = clear;
          u.onerror = clear;
          try {
            window.speechSynthesis.speak(u);
          } catch {
            /* ignore */
          }
        }

        const duration = text
          ? Math.max(mockDurationMs, text.length * 220)
          : mockDurationMs;
        mockTimerRef.current = window.setTimeout(clear, duration + 400);
        return;
      }

      const url = `${AUDIO_BASE}/${sceneId}/${personaId}_${eventId}.mp3`;
      const audio = new Audio();
      // Required for Web Audio API to accept the stream without tainting.
      // S3 bucket must return `Access-Control-Allow-Origin: *` for the audio
      // files; if it doesn't, the stereo panner below will no-op and the
      // audio just plays centered.
      audio.crossOrigin = 'anonymous';
      audio.src = url;
      audio.volume = 0.9;
      audio.preload = 'auto';
      currentAudioRef.current = audio;

      const ctx = getCtx();
      if (ctx) {
        try {
          if (ctx.state === 'suspended') void ctx.resume();
          const src = ctx.createMediaElementSource(audio);
          const panner = ctx.createStereoPanner();
          panner.pan.value = PAN_MAP[personaId] ?? 0;
          src.connect(panner).connect(ctx.destination);
        } catch {
          /* ignore */
        }
      }

      audio.addEventListener('ended', () => setPlayingId(null));
      audio.addEventListener('error', () => setPlayingId(null));

      audio
        .play()
        .then(() => setPlayingId(personaId))
        .catch(() => setPlayingId(null));
    },
    [stop, getCtx, mock, mockDurationMs, voices, sceneId],
  );

  // Auto-play the focused persona's voice at every scene beat — BUT only
  // when the video is actually playing. Gating on `playing` prevents a
  // common bug: on first page load the currentEventId is already 'e1'
  // (time = 0), so without this gate the hook would try to play audio
  // before the user has interacted, get blocked by the browser autoplay
  // policy, but still write to lastAutoKeyRef. Then when the user finally
  // clicks play, the dedup thinks e1 was already played → silence.
  useEffect(() => {
    if (muted || !playing || !currentEventId || !focused || !autoPlayOnFocus)
      return;
    const key = `${sceneId}-${focused}-${currentEventId}`;
    if (key === lastAutoKeyRef.current) return;
    lastAutoKeyRef.current = key;
    const text = getText?.(focused, currentEventId) ?? undefined;
    play(focused, currentEventId, text);
  }, [
    sceneId,
    currentEventId,
    focused,
    muted,
    playing,
    autoPlayOnFocus,
    play,
    getText,
  ]);

  // Stop any in-flight audio when the scene changes — the event IDs
  // collide across scenes but the mp3s don't, so let the new scene
  // start from a clean state.
  useEffect(() => {
    lastAutoKeyRef.current = null;
    stop();
  }, [sceneId, stop]);

  // When the user un-focuses entirely, clear the dedup AND stop any
  // in-progress voice so silence is immediate.
  useEffect(() => {
    if (focused === null) {
      lastAutoKeyRef.current = null;
      stop();
    }
  }, [focused, stop]);

  useEffect(() => {
    if (muted) stop();
  }, [muted, stop]);

  // Kill any in-progress voice the moment the video pauses. Users expect
  // "video stops = everything stops" — letting the quote trail on after
  // the video freezes feels like a bug.
  useEffect(() => {
    if (!playing) stop();
  }, [playing, stop]);

  useEffect(() => () => stop(), [stop]);

  return { play, stop, playingId };
}

export type { PersonaId };
