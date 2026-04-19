import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate as fmAnimate, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Footprints,
  Ghost,
  HeartPulse,
  Info,
  Moon,
  Pause,
  Play,
  Rocket,
  Sparkles,
  UploadCloud,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { usePersonaVoice } from './usePersonaVoice';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

type PersonaId = 'experienced' | 'beginner' | 'talkative' | 'detached';
type EventType =
  | 'exploration'
  | 'tension'
  | 'encounter'
  | 'jump_scare'
  | 'reaction'
  | 'resolution';
type Intent = 'continue' | 'pause';
type Severity = 'high' | 'medium' | 'info';

interface Persona {
  id: PersonaId;
  name: string;
  archetype: string;
  description: string;
  color: string;
  initials: string;
  tagline: string;
  traits: string[];
}

interface PersonaReaction {
  emotion: string;
  quote: string;
  intent: Intent;
  engagement: number;
  note?: string;
}

interface SceneEvent {
  id: string;
  timeSec: number;
  timestamp: string;
  eventType: EventType;
  title: string;
  description: string;
  isPeak: boolean;
  reactions: Record<PersonaId, PersonaReaction>;
}

interface ChartPoint {
  t: number;
  experienced: number;
  beginner: number;
  talkative: number;
  detached: number;
}

interface DesignFinding {
  id: string;
  severity: Severity;
  title: string;
  body: string;
  fix: string;
  affected: PersonaId[];
  timeSec: number;
}

interface LogLine {
  id: number;
  t: string;
  level: 'info' | 'detect' | 'peak' | 'ok';
  msg: string;
}

interface SceneSummary {
  verdict: string;
  summary: string;
  dominantPersona: PersonaId;
  highestSpreadAt: string;
  crossPersonaSpread: number;
}

interface Scene {
  id: string;
  /** Short handle shown on the clip switcher tab, e.g. "The Maid · Corridor" */
  shortTitle: string;
  /** S3 mp4 URL */
  videoUrl: string;
  /** Filename shown above the video player, e.g. "the_maid_clip_01.mp4" */
  filename: string;
  /** One-line descriptor shown below the filename */
  subtitle: string;
  /** Best-effort duration; real value comes from <video> onLoadedMetadata */
  durationSec: number;
  /** Game genre tag used in the header chip */
  genre: string;
  events: SceneEvent[];
  markerPosition: Record<string, { left: string; top: string }>;
  findings: DesignFinding[];
  summary: SceneSummary;
}

/* -------------------------------------------------------------------------- */
/*  Constants                                                                 */
/* -------------------------------------------------------------------------- */

const SCAN_DURATION_MS = 2400;

// Default volume for the clip's own game audio. Kept low so persona
// voice-over sits on top. User can toggle mute via the speaker button
// in the video HUD.
const VIDEO_AUDIO_VOLUME = 0.35;

// Per-scene fallback duration used before the <video> element reports its
// real one (e.g. while still loading metadata, or if the URL is offline).
// Each Scene carries its own durationSec; this is just the default when
// switching clips before metadata loads.
const DEFAULT_VIDEO_DURATION = 58;

/* -------------------------------------------------------------------------- */
/*  Mock data                                                                 */
/* -------------------------------------------------------------------------- */

const personas: Persona[] = [
  {
    id: 'experienced',
    name: 'Alex',
    archetype: 'Analytical Veteran',
    description:
      'Understands horror game design patterns. Predicts mechanics and traps. Comments on craft with dry sarcasm. Not easily scared.',
    color: '#8b9cff',
    initials: 'AL',
    tagline: "I've seen this setup before.",
    traits: ['Pattern-savvy', 'Meta-aware', 'Dry sarcasm'],
  },
  {
    id: 'beginner',
    name: 'Mia',
    archetype: 'Fearful Newcomer',
    description:
      'Little horror experience. Easily scared and highly reactive. Talks to self under stress. Emotion over logic.',
    color: '#ff7a59',
    initials: 'MI',
    tagline: 'NO NO NO please.',
    traits: ['High reactivity', 'Emotionally expressive', 'Quits on shock'],
  },
  {
    id: 'talkative',
    name: 'Jake',
    archetype: 'Streamer / Constant Commentary',
    description:
      "Never stays silent. Thinks out loud, talks to chat, uses humor to handle tension. Acts like a livestreamer.",
    color: '#f5c14f',
    initials: 'JA',
    tagline: "Hi chat, what's up.",
    traits: ['Constant commentary', 'Humor over fear', 'Performs for audience'],
  },
  {
    id: 'detached',
    name: 'Sam',
    archetype: 'Flat / Underreacting',
    description:
      'Emotionally neutral. Observes without strong reaction. Very short sentences, flat tone. Calm even in intense moments.',
    color: '#94a3b8',
    initials: 'SA',
    tagline: 'Sure.',
    traits: ['Minimal expression', 'Understated', 'Unfazed'],
  },
];

const personaById: Record<PersonaId, Persona> = personas.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<PersonaId, Persona>,
);

const scenes: Scene[] = [
  /* ══════════════════════ Scene 1 · the_maid_clip_01 ══════════════════════ */
  {
    id: 'the_maid_clip_01',
    shortTitle: 'The Maid · Corridor',
    videoUrl:
      'https://miever.s3.ap-east-1.amazonaws.com/static/caster-ai/the_maid_clip_01.mp4',
    filename: 'the_maid_clip_01.mp4',
    subtitle: 'Bedroom corridor · horror · 6 detected beats',
    durationSec: 58,
    genre: 'horror',
    events: [
  {
    id: 'e1',
    timeSec: 0,
    timestamp: '00:00',
    eventType: 'exploration',
    title: 'Dark Corridor',
    description: 'Player walks through a dark corridor using a flashlight.',
    isPeak: false,
    reactions: {
      experienced: {
        emotion: 'Observing',
        quote: 'Dark corridor, handheld flashlight. Textbook opening.',
        intent: 'continue',
        engagement: 65,
      },
      beginner: {
        emotion: 'Nervous',
        quote: "Oh no, it's so dark, I really don't like this.",
        intent: 'continue',
        engagement: 45,
      },
      talkative: {
        emotion: 'Hyped',
        quote:
          "Alright chat, into the spooky hallway we go — fresh flashlight batteries, let's do this.",
        intent: 'continue',
        engagement: 86,
      },
      detached: {
        emotion: 'Neutral',
        quote: 'Dark hallway.',
        intent: 'continue',
        engagement: 38,
      },
    },
  },
  {
    id: 'e2',
    timeSec: 5,
    timestamp: '00:05',
    eventType: 'tension',
    title: 'Heartbeat Rising',
    description:
      'Player explores as the environment becomes more unsettling and the heartbeat sound builds.',
    isPeak: false,
    reactions: {
      experienced: {
        emotion: 'Predicting',
        quote: "There's the heartbeat audio. Twenty seconds till something jumps. Watch.",
        intent: 'continue',
        engagement: 78,
      },
      beginner: {
        emotion: 'Frantic',
        quote: "Why is the heartbeat so LOUD? That's not my heart, right? Make it stop.",
        intent: 'continue',
        engagement: 52,
      },
      talkative: {
        emotion: 'Narrating',
        quote:
          "Heartbeat's kicking in, classic horror move — if you're new to the channel, welcome, we're cooked.",
        intent: 'continue',
        engagement: 90,
      },
      detached: {
        emotion: 'Unfazed',
        quote: 'Heartbeat. Loud.',
        intent: 'continue',
        engagement: 42,
      },
    },
  },
  {
    id: 'e3',
    timeSec: 25,
    timestamp: '00:25',
    eventType: 'encounter',
    title: 'Figure on the Bed',
    description:
      'Player sees a humanoid figure sitting on a bed and approaches cautiously.',
    isPeak: false,
    reactions: {
      experienced: {
        emotion: 'Approving',
        quote: "Classic still figure. She'll either stay still or move when we look away.",
        intent: 'continue',
        engagement: 85,
      },
      beginner: {
        emotion: 'Terrified',
        quote: "Is that a person?! Why is she just sitting there?! Don't approach, don't approach!",
        intent: 'continue',
        engagement: 28,
      },
      talkative: {
        emotion: 'Amused',
        quote:
          "Oh hello, lady on the bed — chat, do we say hi, we're saying hi, this is fine.",
        intent: 'continue',
        engagement: 95,
      },
      detached: {
        emotion: 'Observant',
        quote: "Someone's on the bed.",
        intent: 'continue',
        engagement: 50,
      },
    },
  },
  {
    id: 'e4',
    timeSec: 40,
    timestamp: '00:40',
    eventType: 'jump_scare',
    title: 'The Jump',
    description:
      'Door suddenly bursts open and a doll-like girl jumps at the player.',
    isPeak: true,
    reactions: {
      experienced: {
        emotion: 'Impressed',
        quote: 'Ha. The still figure was the decoy. Well-played misdirect.',
        intent: 'continue',
        engagement: 90,
      },
      beginner: {
        emotion: 'Shattered',
        quote: "AHHH NO NO NO that's too much, that's way too much!",
        intent: 'pause',
        engagement: 12,
      },
      talkative: {
        emotion: 'Electrified',
        quote:
          "OH MY GOD WHAT WAS THAT — chat CHAT did you see that, where did she come from?!",
        intent: 'continue',
        engagement: 98,
      },
      detached: {
        emotion: 'Mildly surprised',
        quote: 'Oh. That happened.',
        intent: 'continue',
        engagement: 54,
      },
    },
  },
  {
    id: 'e5',
    timeSec: 46,
    timestamp: '00:46',
    eventType: 'reaction',
    title: 'Sounds in the Dark',
    description:
      'Screen turns black while intense sounds continue briefly.',
    isPeak: false,
    reactions: {
      experienced: {
        emotion: 'Appreciating',
        quote: 'Blackout with audio. Cheaper to render, way more effective. Smart.',
        intent: 'continue',
        engagement: 75,
      },
      beginner: {
        emotion: 'Panicking',
        quote: "What's happening I can't see anything, please please please be over.",
        intent: 'pause',
        engagement: 22,
      },
      talkative: {
        emotion: 'Speculating',
        quote:
          "Annnnd we're black-screened — death transition? Cutscene? Someone in chat tell me.",
        intent: 'continue',
        engagement: 92,
      },
      detached: {
        emotion: 'Watching',
        quote: "Black screen. Sound's still going.",
        intent: 'continue',
        engagement: 48,
      },
    },
  },
  {
    id: 'e6',
    timeSec: 51,
    timestamp: '00:51',
    eventType: 'resolution',
    title: 'Silence',
    description: 'Screen remains black and all sounds stop.',
    isPeak: false,
    reactions: {
      experienced: {
        emotion: 'Reflective',
        quote: "Ending on complete silence. Bold. I'd hold it one more second honestly.",
        intent: 'continue',
        engagement: 72,
      },
      beginner: {
        emotion: 'Relieved',
        quote: "Is it... is it over? Can I breathe? I need a minute.",
        intent: 'pause',
        engagement: 36,
      },
      talkative: {
        emotion: 'Pondering',
        quote:
          "And scene? Just like that? Kind of bold, kind of broken — chat, hit the bell.",
        intent: 'continue',
        engagement: 82,
      },
      detached: {
        emotion: 'Done',
        quote: 'Done.',
        intent: 'continue',
        engagement: 44,
      },
    },
  },
    ],
    markerPosition: {
      e1: { left: '18%', top: '58%' },
      e2: { left: '34%', top: '44%' },
      e3: { left: '50%', top: '46%' },
      e4: { left: '62%', top: '40%' },
      e5: { left: '50%', top: '52%' },
      e6: { left: '50%', top: '50%' },
    },
    findings: [
      {
        id: 'f1',
        severity: 'info',
        title: 'Maximum emotional spread at the jump scare',
        body:
          "At 00:40 the four personas reach their widest spread of the clip: Talkative 98, Experienced 90, Detached 54, Beginner 12. Same beat, four entirely different emotional outputs — exactly the variance you want from a focal moment.",
        fix: "No action needed. The peak is doing what a peak should: producing distinct readings instead of a single averaged response.",
        affected: ['talkative', 'experienced', 'detached', 'beginner'],
        timeSec: 40,
      },
      {
        id: 'f2',
        severity: 'info',
        title: 'Scene is content-gold for streamer-style play',
        body:
          "Talkative averages 88 across the clip and peaks at 98. The misdirect, blackout, and silent ending each generate a fresh verbal reaction — every beat is potential clip material. This scene is highly shareable.",
        fix: "Note as a reference beat for 'streamer optimization' — moments designed to generate continuous commentary without diluting the core experience.",
        affected: ['talkative'],
        timeSec: 40,
      },
      {
        id: 'f3',
        severity: 'info',
        title: 'Misdirect earns the scare for analytical players',
        body:
          "Experienced reads the still figure at 00:25 as a decoy setup (85), then rewards the 00:40 reveal with a rare 'well-played' (90). The scene treats genre-literate players as informed readers — a valuable signal for your core audience.",
        fix: "Surface the misdirect technique as a design pattern in your internal playbook. Reuse the structure for future scenes.",
        affected: ['experienced'],
        timeSec: 40,
      },
      {
        id: 'f4',
        severity: 'medium',
        title: 'Beginner is overwhelmed throughout the second half',
        body:
          "Beginner's engagement falls from 52 at the heartbeat build to 12 at the scare and stays under 25 through the blackout. They keep watching, but the experience is dominated by stress rather than enjoyment.",
        fix: "Offer a low-intensity accessibility mode: shorter heartbeat ramp, softer stinger, and a 1.5s warning tone before scripted scares. Keeps the design intact for everyone else.",
        affected: ['beginner'],
        timeSec: 40,
      },
    ],
    summary: {
      verdict: 'Same beat, four very different readings.',
      summary:
        "This scene generates a wide spread of emotional responses across the four player types. Experienced reads the misdirect as craft. Talkative narrates every moment — content-gold for streamers. Detached hovers around baseline; calm even through the scare. Beginner is on the edge throughout, fully overwhelmed at the peak. The widest spread happens at 00:40 (range of 86 points across personas), which is exactly where you want a clip's emotional fan-out.",
      dominantPersona: 'talkative',
      highestSpreadAt: '00:40',
      crossPersonaSpread: 86,
    },
  },

  /* ══════════════════════ Scene 2 · iwanna_clip_01 ══════════════════════ */
  {
    id: 'iwanna_clip_01',
    shortTitle: 'I Wanna · Tree Zone',
    videoUrl:
      'https://miever.s3.ap-east-1.amazonaws.com/static/caster-ai/the_maid_clip_02.mp4',
    filename: 'iwanna_clip_01.mp4',
    subtitle: 'Falling-apple platformer · kaizo · 9 detected beats',
    durationSec: 44,
    genre: 'kaizo platformer',
    events: [
      {
        id: 'e1',
        timeSec: 0,
        timestamp: '00:00',
        eventType: 'exploration',
        title: 'Tree Zone',
        description:
          'Player attempts to navigate through the tree area with falling apples.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Recognizing',
            quote: "I Wanna Be The Guy. Do not stand under the pretty apples.",
            intent: 'continue',
            engagement: 78,
          },
          beginner: {
            emotion: 'Cheerful',
            quote: "Oh, a cute little tree level! This one looks fine.",
            intent: 'continue',
            engagement: 72,
          },
          talkative: {
            emotion: 'Performing',
            quote:
              "Chat, I Wanna Be The Guy — buckle up, this is gonna be pain.",
            intent: 'continue',
            engagement: 92,
          },
          detached: {
            emotion: 'Neutral',
            quote: 'Trees.',
            intent: 'continue',
            engagement: 40,
          },
        },
      },
      {
        id: 'e2',
        timeSec: 3,
        timestamp: '00:03',
        eventType: 'jump_scare',
        title: 'Killer Apple',
        description: 'Apples suddenly fall and kill the player unexpectedly.',
        isPeak: true,
        reactions: {
          experienced: {
            emotion: 'Smug',
            quote: "Yep. That apple was loaded. Called it.",
            intent: 'continue',
            engagement: 82,
          },
          beginner: {
            emotion: 'Outraged',
            quote: "WHAT?! I didn't even DO anything, the APPLE killed me?!",
            intent: 'pause',
            engagement: 24,
          },
          talkative: {
            emotion: 'Electrified',
            quote:
              "NO WAY — chat, chat, an APPLE, an APPLE just murdered me!",
            intent: 'continue',
            engagement: 96,
          },
          detached: {
            emotion: 'Bemused',
            quote: "Huh. That's new.",
            intent: 'continue',
            engagement: 48,
          },
        },
      },
      {
        id: 'e3',
        timeSec: 5,
        timestamp: '00:05',
        eventType: 'tension',
        title: 'Pattern Learning',
        description:
          'Player retries multiple times and struggles with hidden traps.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Methodical',
            quote: "Two blind tries is the toll. That's the design.",
            intent: 'continue',
            engagement: 80,
          },
          beginner: {
            emotion: 'Frantic',
            quote: "Every apple is a TRAP, how am I supposed to know which?!",
            intent: 'continue',
            engagement: 30,
          },
          talkative: {
            emotion: 'Ranting',
            quote:
              "Strat is trial, error, and crying, chat. Tag it as #life.",
            intent: 'continue',
            engagement: 94,
          },
          detached: {
            emotion: 'Accepting',
            quote: 'Still apples.',
            intent: 'continue',
            engagement: 42,
          },
        },
      },
      {
        id: 'e4',
        timeSec: 13,
        timestamp: '00:13',
        eventType: 'jump_scare',
        title: 'Second Death',
        description: 'Player dies again due to another unexpected trap.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Analyzing',
            quote: "Second unfair apple. Designer wants us desensitized.",
            intent: 'continue',
            engagement: 76,
          },
          beginner: {
            emotion: 'Melting',
            quote: "NO NO NO not AGAIN, I literally can't do this.",
            intent: 'pause',
            engagement: 18,
          },
          talkative: {
            emotion: 'Cackling',
            quote:
              "RIP me — chat, is anyone else rooting for the apples now?",
            intent: 'continue',
            engagement: 93,
          },
          detached: {
            emotion: 'Flat',
            quote: 'Dead again.',
            intent: 'continue',
            engagement: 44,
          },
        },
      },
      {
        id: 'e5',
        timeSec: 14.5,
        timestamp: '00:14',
        eventType: 'tension',
        title: 'Grinding Through',
        description:
          'Continued attempts with increasing frustration but improving performance.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Locking in',
            quote: "Getting the rhythm. Two rows left to the safe path.",
            intent: 'continue',
            engagement: 85,
          },
          beginner: {
            emotion: 'Coping',
            quote: "Okay... okay... don't look at the red ones... breathe.",
            intent: 'continue',
            engagement: 46,
          },
          talkative: {
            emotion: 'Rallying',
            quote:
              "We're LEARNING, chat! This is growth! This is character development!",
            intent: 'continue',
            engagement: 88,
          },
          detached: {
            emotion: 'Observing',
            quote: 'Getting closer.',
            intent: 'continue',
            engagement: 52,
          },
        },
      },
      {
        id: 'e6',
        timeSec: 26,
        timestamp: '00:26',
        eventType: 'resolution',
        title: 'Tree Cleared',
        description: 'Player successfully clears the tree section.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Satisfied',
            quote: "Clean. Muscle memory kicked in around attempt five.",
            intent: 'continue',
            engagement: 90,
          },
          beginner: {
            emotion: 'Elated',
            quote: "I DID IT?! I actually did it! Oh my GOD!",
            intent: 'continue',
            engagement: 85,
          },
          talkative: {
            emotion: 'Triumphant',
            quote:
              "LET'S GO chat, mash the follow button, we earned this one!",
            intent: 'continue',
            engagement: 98,
          },
          detached: {
            emotion: 'Mild relief',
            quote: 'Passed it.',
            intent: 'continue',
            engagement: 58,
          },
        },
      },
      {
        id: 'e7',
        timeSec: 27,
        timestamp: '00:27',
        eventType: 'exploration',
        title: 'Stone Platforms',
        description: 'Player moves smoothly across stone platforms.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Suspicious',
            quote: "Calm section. They always give you one before the punch.",
            intent: 'continue',
            engagement: 72,
          },
          beginner: {
            emotion: 'Relieved',
            quote: "Oh thank goodness, platforms. I can do platforms.",
            intent: 'continue',
            engagement: 66,
          },
          talkative: {
            emotion: 'Cruising',
            quote:
              "Victory lap, chat — normal game activities, nothing can go wrong.",
            intent: 'continue',
            engagement: 90,
          },
          detached: {
            emotion: 'Neutral',
            quote: 'Stones.',
            intent: 'continue',
            engagement: 46,
          },
        },
      },
      {
        id: 'e8',
        timeSec: 37,
        timestamp: '00:37',
        eventType: 'encounter',
        title: 'New Challenge',
        description: 'Player enters a new area with a different challenge layout.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Bracing',
            quote: "New hazard set. Here comes the next cheap death.",
            intent: 'continue',
            engagement: 82,
          },
          beginner: {
            emotion: 'Deflated',
            quote: "There's MORE? Please tell me this one's easier.",
            intent: 'continue',
            engagement: 34,
          },
          talkative: {
            emotion: 'Curious',
            quote:
              "Chat there's a NEW THING — no idea what it does, let's find out!",
            intent: 'continue',
            engagement: 95,
          },
          detached: {
            emotion: 'Observing',
            quote: 'New room.',
            intent: 'continue',
            engagement: 48,
          },
        },
      },
      {
        id: 'e9',
        timeSec: 42,
        timestamp: '00:42',
        eventType: 'tension',
        title: 'One Jump Left',
        description: 'Player approaches a near-success moment with remaining risk.',
        isPeak: false,
        reactions: {
          experienced: {
            emotion: 'Focused',
            quote: "One pixel-perfect jump. This is where runs die.",
            intent: 'continue',
            engagement: 92,
          },
          beginner: {
            emotion: 'Pleading',
            quote: "Please, please PLEASE just let me make it.",
            intent: 'continue',
            engagement: 40,
          },
          talkative: {
            emotion: 'Electrified',
            quote:
              "ONE JUMP chat, ONE JUMP from freedom, somebody pray for me!",
            intent: 'continue',
            engagement: 98,
          },
          detached: {
            emotion: 'Mild interest',
            quote: 'Almost there.',
            intent: 'continue',
            engagement: 56,
          },
        },
      },
    ],
    markerPosition: {
      e1: { left: '22%', top: '42%' },
      e2: { left: '50%', top: '30%' },
      e3: { left: '40%', top: '55%' },
      e4: { left: '62%', top: '32%' },
      e5: { left: '45%', top: '50%' },
      e6: { left: '78%', top: '58%' },
      e7: { left: '50%', top: '66%' },
      e8: { left: '35%', top: '44%' },
      e9: { left: '72%', top: '38%' },
    },
    findings: [
      {
        id: 'f1',
        severity: 'info',
        title: 'Maximum spread at the first surprise death',
        body:
          "At 00:03 — the first unearned apple death — engagement spreads 72 points across personas: Talkative 96, Experienced 82, Detached 48, Beginner 24. One player makes a highlight reel; another is already reaching for Alt+F4.",
        fix: "No action. This is the kaizo thesis in 3 seconds: the same unfair death is content for some players and a wall for others. The spread is the feature.",
        affected: ['talkative', 'beginner', 'experienced', 'detached'],
        timeSec: 3,
      },
      {
        id: 'f2',
        severity: 'medium',
        title: 'Beginner collapses after two unearned deaths',
        body:
          "Beginner falls from 72 → 24 at the first surprise death, then to 18 at the second. Fourteen seconds of play, two deaths that can't be pattern-anticipated. That's usually enough to lose the novice audience entirely.",
        fix: "If targeting a wider audience, gate the unpredictable traps behind an opt-in 'classic difficulty' toggle. Keep the first 30 seconds pattern-learnable, even if the late game stays brutal.",
        affected: ['beginner'],
        timeSec: 13,
      },
      {
        id: 'f3',
        severity: 'info',
        title: 'Punishment loop compresses into shareable content',
        body:
          "Talkative averages 93 across the clip. Every death is a clip. Every retry is a beat. The frustration structure IS the content format — short, loud, reactable.",
        fix: "Note as a reference for streamer-first design. Compressing failure into 2-3 second loops optimizes for social clipping and VOD highlight reels.",
        affected: ['talkative'],
        timeSec: 3,
      },
      {
        id: 'f4',
        severity: 'info',
        title: 'Calm section drags for pattern-savvy players',
        body:
          "Experienced drops from 85 → 72 during the stone platform section (00:27 – 00:37). Ten seconds with no new pattern to learn reads as filler to a player who plays for the puzzle.",
        fix: "Compress the stone section, or hide a subtle reward in it — a visual easter egg, a mechanic telegraph for the next zone. Give pattern-readers something to read.",
        affected: ['experienced'],
        timeSec: 27,
      },
    ],
    summary: {
      verdict: 'Pure frustration-loop content, extreme persona spread.',
      summary:
        "The iwanna thesis in 44 seconds: unearned deaths, slow mastery, eventual triumph. The first surprise death produces a 72-point engagement spread across personas — wider than most horror scenes. Talkative averages 93 and makes content from every retry. Beginner collapses twice before recovering. The structure filters hard for a specific player: high frustration tolerance, pattern-learner, self-motivated. If the target audience includes casual players, the unearned-death pattern needs an accessibility toggle.",
      dominantPersona: 'talkative',
      highestSpreadAt: '00:03',
      crossPersonaSpread: 72,
    },
  },
];

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function fmt(t: number): string {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

function clockNow(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${d
    .getMilliseconds()
    .toString()
    .padStart(3, '0')
    .slice(0, 2)}`;
}

function usePersonaCurves(scene: Scene): ChartPoint[] {
  return useMemo(() => {
    const pts: ChartPoint[] = [];
    const baselineByPersona: Record<PersonaId, number> = {
      experienced: 60,
      beginner: 40,
      talkative: 75,
      detached: 42,
    };
    const ids: PersonaId[] = ['experienced', 'beginner', 'talkative', 'detached'];
    const duration = Math.max(1, Math.ceil(scene.durationSec));
    for (let t = 0; t <= duration; t += 1) {
      const point: ChartPoint = {
        t,
        experienced: baselineByPersona.experienced + 3 * Math.sin(t * 0.3),
        beginner: baselineByPersona.beginner + 5 * Math.cos(t * 0.28 + 1),
        talkative: baselineByPersona.talkative + 3 * Math.sin(t * 0.22 + 2),
        detached: baselineByPersona.detached + 2 * Math.cos(t * 0.2 + 0.5),
      };

      for (const ev of scene.events) {
        const d = t - ev.timeSec;
        const w = ev.isPeak ? 3.1 : 2.5;
        const falloff = Math.exp(-(d * d) / (2 * w * w));
        for (const id of ids) {
          point[id] +=
            (ev.reactions[id].engagement - baselineByPersona[id]) * falloff;
        }
      }
      for (const id of ids) {
        point[id] = Math.round(Math.max(0, Math.min(100, point[id])));
      }
      pts.push(point);
    }
    return pts;
  }, []);
}

function eventColor(type: EventType): string {
  switch (type) {
    case 'exploration':
      return '#8b9cff'; // corridor blue
    case 'tension':
      return '#f5a142'; // heartbeat amber
    case 'encounter':
      return '#22e3c4'; // encounter teal
    case 'jump_scare':
      return '#ff5a4e'; // peak red
    case 'reaction':
      return '#c77dff'; // afterglow purple
    case 'resolution':
      return '#94a3b8'; // silence grey
  }
}

function eventIcon(type: EventType) {
  switch (type) {
    case 'exploration':
      return <Footprints className="h-3.5 w-3.5" />;
    case 'tension':
      return <HeartPulse className="h-3.5 w-3.5" />;
    case 'encounter':
      return <Eye className="h-3.5 w-3.5" />;
    case 'jump_scare':
      return <Ghost className="h-3.5 w-3.5" />;
    case 'reaction':
      return <EyeOff className="h-3.5 w-3.5" />;
    case 'resolution':
      return <Moon className="h-3.5 w-3.5" />;
  }
}

function eventLabel(type: EventType): string {
  switch (type) {
    case 'exploration':
      return 'Exploration';
    case 'tension':
      return 'Tension';
    case 'encounter':
      return 'Encounter';
    case 'jump_scare':
      return 'Jump Scare';
    case 'reaction':
      return 'Reaction';
    case 'resolution':
      return 'Silence';
  }
}

function intentIcon(i: Intent) {
  switch (i) {
    case 'continue':
      return <Play className="h-3 w-3" />;
    case 'pause':
      return <Pause className="h-3 w-3" />;
  }
}

function intentLabel(i: Intent): string {
  switch (i) {
    case 'continue':
      return 'Engaged';
    case 'pause':
      return 'Pausing';
  }
}

function severityTone(s: Severity) {
  switch (s) {
    case 'high':
      return {
        chip: 'border-hot-400/40 bg-hot-500/15 text-hot-400',
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
        label: 'High',
      };
    case 'medium':
      return {
        chip: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
        icon: <Zap className="h-3.5 w-3.5" />,
        label: 'Medium',
      };
    case 'info':
      return {
        chip: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
        icon: <Info className="h-3.5 w-3.5" />,
        label: 'On target',
      };
  }
}

/* -------------------------------------------------------------------------- */
/*  Atoms                                                                     */
/* -------------------------------------------------------------------------- */

function CountUp({
  value,
  duration = 0.5,
  className = '',
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    const controls = fmAnimate(prev.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setDisplay(v),
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, duration]);
  return <span className={className}>{Math.round(display)}</span>;
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <motion.div
        initial={{ rotate: -10, scale: 0.9 }}
        animate={{ rotate: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 shadow-glow"
      >
        <Users className="h-[18px] w-[18px] text-white" />
        <span className="absolute -inset-px rounded-xl ring-1 ring-white/10" />
      </motion.div>
      <div className="flex flex-col leading-tight">
        <span className="text-[15px] font-semibold tracking-tight">
          Caster<span className="text-brand-400">AI</span>
        </span>
        <span className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
          Synthetic playtesting
        </span>
      </div>
    </div>
  );
}

function PersonaAvatar({
  persona,
  size = 32,
  active = false,
}: {
  persona: Persona;
  size?: number;
  active?: boolean;
}) {
  return (
    <div
      className="relative grid shrink-0 place-items-center rounded-xl border font-semibold"
      style={{
        width: size,
        height: size,
        backgroundColor: `${persona.color}26`,
        borderColor: active ? persona.color : `${persona.color}66`,
        color: persona.color,
        fontSize: size * 0.36,
        boxShadow: active ? `0 0 22px ${persona.color}66` : undefined,
      }}
    >
      {persona.initials}
    </div>
  );
}

// 3 animated bars shown next to the speaker button while a persona is speaking
function SpeakingWaves({ color }: { color: string }) {
  return (
    <div className="flex items-end gap-0.5">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="block w-[3px] rounded-full"
          style={{ background: color, height: 10 }}
          animate={{ scaleY: [0.3, 1, 0.5, 0.9, 0.3] }}
          transition={{
            duration: 0.9,
            repeat: Infinity,
            delay: i * 0.12,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Header                                                                    */
/* -------------------------------------------------------------------------- */

function Header({
  onRun,
  analyzing,
  onReport,
}: {
  onRun: () => void;
  analyzing: boolean;
  onReport: () => void;
}) {
  const items: { label: string; action?: () => void; active?: boolean }[] = [
    { label: 'Overview' },
    { label: 'Playtest', active: true },
    { label: 'Personas' },
    { label: 'Timeline' },
    { label: 'Report', action: onReport },
  ];
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-ink-950/70 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
        <div className="flex items-center gap-10">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {items.map((it) => (
              <button
                key={it.label}
                onClick={it.action}
                className={`relative rounded-lg px-3 py-1.5 text-[13px] transition ${
                  it.active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {it.label}
                {it.active && (
                  <motion.span
                    layoutId="nav-underline"
                    className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-brand-400"
                  />
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[12px] text-slate-300 md:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10d4b2]" />
            Persona cohort v2.4 · online
          </div>
          <button
            onClick={onReport}
            className="hidden items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-slate-200 transition hover:bg-white/10 md:inline-flex"
          >
            <Download className="h-4 w-4" />
            Design review
          </button>
          <button
            onClick={onRun}
            disabled={analyzing}
            className={`group relative inline-flex items-center gap-2 overflow-hidden rounded-lg px-3.5 py-2 text-[13px] font-semibold transition ${
              analyzing
                ? 'cursor-not-allowed bg-white/5 text-slate-300'
                : 'bg-gradient-to-br from-brand-500 to-accent-500 text-white shadow-glow hover:brightness-110'
            }`}
          >
            <Zap className="h-4 w-4" />
            {analyzing ? 'Running playtest…' : 'Run playtest'}
            {!analyzing && (
              <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition group-hover:translate-x-full" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/*  Hero                                                                      */
/* -------------------------------------------------------------------------- */

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto max-w-7xl px-6 pt-12 pb-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="max-w-3xl"
        >
          <span className="pill mb-4">
            <Sparkles className="h-3.5 w-3.5 text-brand-400" />
            Synthetic playtesting for game studios
          </span>
          <h1 className="text-balance text-4xl font-bold leading-[1.1] tracking-tight text-white md:text-5xl">
            Pre-launch player reaction analysis for{' '}
            <span className="bg-gradient-to-br from-brand-400 via-white to-accent-400 bg-clip-text text-transparent">
              gameplay scenes.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-slate-400">
            Model how distinct player types respond to your gameplay
            footage. Each persona in our library captures a different
            psychological profile — analytical, anxious, performative,
            detached, and more. Get per-beat engagement curves,
            in-character reactions with voice synthesis, and actionable
            design feedback before your build reaches real players.
          </p>
        </motion.div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Scanning overlay                                                          */
/* -------------------------------------------------------------------------- */

function ScanningOverlay({
  progress,
  revealed,
  logs,
  events,
  markerPosition,
}: {
  progress: number;
  revealed: Set<string>;
  logs: LogLine[];
  events: SceneEvent[];
  markerPosition: Record<string, { left: string; top: string }>;
}) {
  return (
    <motion.div
      key="scan"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-xl"
    >
      <div className="absolute inset-0 bg-ink-950/60 backdrop-blur-[2px]" />
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'linear-gradient(rgba(139,156,255,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(139,156,255,0.18) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />
      <motion.div
        initial={{ top: '0%' }}
        animate={{ top: '100%' }}
        transition={{ duration: SCAN_DURATION_MS / 1000, ease: 'linear' }}
        className="absolute inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-brand-400 to-transparent"
        style={{ boxShadow: '0 0 24px #8b9cff, 0 0 8px #8b9cff' }}
      />

      {events.map((ev) => {
        const shown = revealed.has(ev.id);
        const pos = markerPosition[ev.id];
        if (!pos) return null;
        return (
          <motion.div
            key={ev.id}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{
              opacity: shown ? 1 : 0,
              scale: shown ? 1 : 0.4,
            }}
            transition={{ type: 'spring', stiffness: 340, damping: 18 }}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: pos.left, top: pos.top }}
          >
            <div
              className="grid h-7 w-7 place-items-center rounded-full border"
              style={{
                borderColor: eventColor(ev.eventType),
                backgroundColor: `${eventColor(ev.eventType)}33`,
                boxShadow: `0 0 18px ${eventColor(ev.eventType)}`,
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: eventColor(ev.eventType) }}
              />
            </div>
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: shown ? 1 : 0, y: 0 }}
              transition={{ delay: 0.1 }}
              className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white backdrop-blur"
            >
              {ev.timestamp} · {eventLabel(ev.eventType)}
            </motion.div>
          </motion.div>
        );
      })}

      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          <div className="inline-flex items-center gap-2 text-brand-400">
            <Brain className="h-5 w-5 animate-pulse" />
            <span className="text-[11px] uppercase tracking-[0.24em]">
              CasterAI · running playtest
            </span>
          </div>
          <div className="mt-3 font-mono text-3xl font-semibold tabular-nums text-white">
            {progress.toFixed(0)}
            <span className="text-lg text-slate-400">%</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {revealed.size} of {events.length} scene beats detected · persona responses generated
          </div>
          <div className="mx-auto mt-3 h-1 w-56 overflow-hidden rounded-full bg-white/10">
            <motion.div
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.15 }}
              className="h-full rounded-full bg-gradient-to-r from-brand-500 to-accent-500"
            />
          </div>
        </div>
      </div>

      <div className="absolute inset-x-3 bottom-2 max-h-20 overflow-hidden">
        <div className="flex flex-col justify-end gap-0.5">
          {logs.slice(-5).map((l) => (
            <motion.div
              key={l.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="font-mono text-[10.5px] text-slate-400"
            >
              <span className="text-slate-600">{l.t}</span>{' '}
              <span
                className={
                  l.level === 'peak'
                    ? 'text-hot-400'
                    : l.level === 'detect'
                    ? 'text-brand-400'
                    : l.level === 'ok'
                    ? 'text-emerald-400'
                    : 'text-slate-400'
                }
              >
                {l.msg}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Video player                                                              */
/* -------------------------------------------------------------------------- */

function VideoPlayer({
  scene,
  videoRef,
  currentTime,
  playing,
  peakActive,
  currentEvent,
  analyzing,
  speaking,
  scanProgress,
  revealedEvents,
  scanLogs,
  onToggle,
  onSeek,
  onTimeUpdate,
  onVideoEnded,
  onVideoReady,
  onDurationChange,
  duration,
}: {
  scene: Scene;
  videoRef: React.RefObject<HTMLVideoElement>;
  currentTime: number;
  duration: number;
  playing: boolean;
  peakActive: boolean;
  currentEvent: SceneEvent | null;
  analyzing: boolean;
  /** Whether a persona voice is currently playing — used to duck video audio. */
  speaking: boolean;
  scanProgress: number;
  revealedEvents: Set<string>;
  scanLogs: LogLine[];
  onToggle: () => void;
  onSeek: (t: number) => void;
  onTimeUpdate: (t: number) => void;
  onVideoEnded: () => void;
  onVideoReady: () => void;
  onDurationChange: (d: number) => void;
}) {
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const [shockId, setShockId] = useState<string | null>(null);
  const [videoMuted, setVideoMuted] = useState(false);
  // Local mirror of the "video loaded enough to play" state, just for the
  // loading spinner + button disable. The source of truth is lifted to App
  // so the voice hook can gate auto-play on it.
  const [videoLoadedLocal, setVideoLoadedLocal] = useState(false);
  // True while the video element is fetching more data (seek target not
  // buffered, network stall, etc.). Drives the spinner so the user
  // doesn't see "black frame, nothing happening" as a bug.
  const [videoBusy, setVideoBusy] = useState(false);
  const markReady = () => {
    setVideoLoadedLocal(true);
    onVideoReady();
  };
  const lastEventRef = useRef<string | null>(null);

  useEffect(() => {
    if (currentEvent && currentEvent.id !== lastEventRef.current) {
      lastEventRef.current = currentEvent.id;
      setShockId(`${currentEvent.id}-${Date.now()}`);
    }
  }, [currentEvent]);

  // Sync React's `playing` intent to the real <video> element.
  // `playing` is updated optimistically in togglePlay so the button UI
  // feels instant; this effect then actually calls play()/pause().
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (analyzing) {
      v.pause();
      return;
    }
    if (playing) {
      v.play().catch(() => {
        /* autoplay blocked or not ready — ignore; button stays responsive */
      });
    } else {
      v.pause();
    }
  }, [playing, analyzing, videoRef]);

  // Smoothly animate video volume: duck when a persona is speaking,
  // silence during scan, lower while playing normally.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = videoMuted;
    const target =
      videoMuted || analyzing
        ? 0
        : speaking
        ? 0.04 // ducked while persona speaks
        : VIDEO_AUDIO_VOLUME;
    const controls = fmAnimate(v.volume, target, {
      duration: 0.3,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (vol) => {
        v.volume = Math.max(0, Math.min(1, vol));
      },
    });
    return () => controls.stop();
  }, [videoMuted, analyzing, speaking, videoRef]);

  // Poll video.currentTime via rAF, but throttle to ~15 Hz so we don't
  // thrash React with 60 re-renders per second. Chart playhead and metrics
  // still feel smooth at this rate; framer-motion fills the in-between.
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const tick = () => {
      const v = videoRef.current;
      if (v && !v.paused) {
        const t = v.currentTime;
        if (last < 0 || t < last || t - last >= 0.066) {
          last = t;
          onTimeUpdateRef.current(t);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [videoRef]);

  const shockPos = currentEvent ? scene.markerPosition[currentEvent.id] : undefined;
  const shockColor = currentEvent ? eventColor(currentEvent.eventType) : '#fff';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
      animate={peakActive ? { x: [0, -3, 3, -2, 2, -1, 0] } : { x: 0 }}
      className={`card relative overflow-hidden p-3 ${
        peakActive ? 'shadow-peak' : ''
      }`}
    >
      <AnimatePresence>
        {peakActive && (
          <motion.div
            key="glow"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="pointer-events-none absolute inset-0 rounded-2xl"
            style={{
              boxShadow:
                '0 0 0 1px rgba(255,90,78,0.35), inset 0 0 80px rgba(255,90,78,0.25)',
            }}
          />
        )}
      </AnimatePresence>

      <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
        {/* Real gameplay footage */}
        <video
          ref={videoRef}
          src={scene.videoUrl}
          preload="auto"
          playsInline
          muted={videoMuted}
          onEnded={onVideoEnded}
          onLoadedMetadata={(e) => {
            const d = (e.target as HTMLVideoElement).duration;
            if (Number.isFinite(d) && d > 0) onDurationChange(d);
          }}
          onLoadedData={markReady}
          onCanPlay={() => {
            markReady();
            setVideoBusy(false);
          }}
          onSeeking={() => setVideoBusy(true)}
          onSeeked={() => setVideoBusy(false)}
          onWaiting={() => setVideoBusy(true)}
          onPlaying={() => setVideoBusy(false)}
          className="absolute inset-0 h-full w-full object-contain"
        />
        {/* Subtle vignette + grid overlay so markers & HUD stay legible */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_60%,rgba(0,0,0,0.5)_100%)]" />

        <div className="absolute inset-0">
          <AnimatePresence>
            {shockId && shockPos && !analyzing && (
              <motion.div
                key={shockId}
                initial={{ scale: 0, opacity: 0.9 }}
                animate={{ scale: 8, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1, ease: 'easeOut' }}
                className="pointer-events-none absolute h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                style={{
                  left: shockPos.left,
                  top: shockPos.top,
                  borderColor: shockColor,
                }}
              />
            )}
          </AnimatePresence>

          <AnimatePresence>
            {peakActive && (
              <motion.div
                key="peak-vignette"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0.25, 0.55, 0.25] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.1, repeat: Infinity }}
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 58% 42%, transparent 40%, rgba(255,90,78,0.4) 100%)',
                }}
              />
            )}
          </AnimatePresence>
        </div>

        <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 text-[11px] text-slate-300">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-md bg-black/45 px-2 py-1 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
              PLAYTEST
            </span>
            <span className="rounded-md bg-black/45 px-2 py-1 backdrop-blur-sm">
              Scene · The Maid · Bedroom corridor
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setVideoMuted((m) => !m);
              }}
              title={videoMuted ? 'Unmute clip audio' : 'Mute clip audio'}
              aria-label={videoMuted ? 'Unmute clip audio' : 'Mute clip audio'}
              className="grid h-6 w-6 place-items-center rounded-md bg-black/45 text-slate-300 transition hover:text-white"
            >
              {videoMuted ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
            <span className="rounded-md bg-black/45 px-2 py-1 font-mono tabular-nums backdrop-blur-sm">
              {fmt(currentTime)} / {fmt(duration)}
            </span>
          </div>
        </div>

        {/* Live beat caption — reads what's happening right now */}
        <div className="absolute bottom-3 left-3 max-w-xs">
          <AnimatePresence mode="wait">
            {currentEvent && !analyzing && (
              <motion.div
                key={currentEvent.id}
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="rounded-lg bg-black/65 px-3 py-2 backdrop-blur-md"
                style={{
                  boxShadow: `inset 0 0 0 1px ${eventColor(currentEvent.eventType)}66, 0 12px 24px -12px ${eventColor(currentEvent.eventType)}55`,
                }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="grid h-5 w-5 place-items-center rounded"
                    style={{
                      background: `${eventColor(currentEvent.eventType)}22`,
                      color: eventColor(currentEvent.eventType),
                    }}
                  >
                    {eventIcon(currentEvent.eventType)}
                  </span>
                  <span
                    className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                    style={{ color: eventColor(currentEvent.eventType) }}
                  >
                    {eventLabel(currentEvent.eventType)}
                  </span>
                  <span className="font-mono text-[10.5px] tabular-nums text-slate-500">
                    {currentEvent.timestamp}
                  </span>
                </div>
                <div className="mt-1 text-[13px] font-semibold leading-tight text-white">
                  {currentEvent.title}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Spinner while the clip is loading, seeking, or buffering */}
        {(!videoLoadedLocal || videoBusy) && !analyzing && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-white/60" />
          </div>
        )}

        <button
          onClick={onToggle}
          disabled={analyzing || !videoLoadedLocal}
          className="group absolute inset-0 grid place-items-center"
          aria-label={playing ? 'Pause' : 'Play'}
        >
          <motion.span
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="grid h-16 w-16 place-items-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md transition md:opacity-0 md:group-hover:opacity-100"
            style={{ opacity: playing && !analyzing ? undefined : 1 }}
          >
            {playing ? (
              <Pause className="h-6 w-6" />
            ) : (
              <Play className="ml-0.5 h-6 w-6" />
            )}
          </motion.span>
        </button>

        <AnimatePresence>
          {analyzing && (
            <ScanningOverlay
              progress={scanProgress}
              revealed={revealedEvents}
              logs={scanLogs}
              events={scene.events}
              markerPosition={scene.markerPosition}
            />
          )}
        </AnimatePresence>
      </div>

      <div className="mt-3 flex items-center gap-3 px-1.5 pb-1.5">
        <button
          onClick={onToggle}
          disabled={analyzing}
          className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 text-white shadow-glow transition hover:brightness-110 disabled:opacity-60"
        >
          {playing ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="ml-0.5 h-4 w-4" />
          )}
        </button>

        <div
          role="slider"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Math.floor(currentTime)}
          tabIndex={0}
          className="group relative flex h-5 flex-1 cursor-pointer items-center outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(
              0,
              Math.min(1, (e.clientX - rect.left) / rect.width),
            );
            onSeek(ratio * duration);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight')
              onSeek(Math.min(duration, currentTime + 1));
            if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 1));
          }}
        >
          {/* Visual bar, vertically centered inside a taller hit area */}
          <div className="relative h-1.5 w-full rounded-full bg-white/[0.08] transition group-hover:h-2">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-brand-500 to-accent-500"
              style={{ width: `${progress}%` }}
            />
            {scene.events
              .filter((ev) => ev.timeSec <= duration)
              .map((ev) => (
                <div
                  key={ev.id}
                  className="pointer-events-none absolute top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-sm"
                  style={{
                    left: `${(ev.timeSec / duration) * 100}%`,
                    background: ev.isPeak ? '#ff5a4e' : 'rgba(255,255,255,0.55)',
                    boxShadow: ev.isPeak ? '0 0 8px #ff5a4e' : undefined,
                  }}
                />
              ))}
            <motion.div
              animate={{ left: `${progress}%` }}
              transition={{ type: 'tween', ease: 'linear', duration: 0.08 }}
              className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-glow"
            />
          </div>
        </div>

        <span className="font-mono text-[12px] tabular-nums text-slate-400">
          {fmt(currentTime)} · {fmt(duration)}
        </span>
      </div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Beat strip — horizontal scene timeline below the video                    */
/* -------------------------------------------------------------------------- */

function BeatStrip({
  events,
  currentEventId,
  onJump,
}: {
  events: SceneEvent[];
  currentEventId: string | null;
  onJump: (t: number) => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, delay: 0.1 }}
      className={`mt-3 grid gap-2 ${
        events.length <= 6
          ? 'grid-cols-3 sm:grid-cols-6'
          : 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-9'
      }`}
    >
      {events.map((ev) => {
        const isCurrent = currentEventId === ev.id;
        const color = eventColor(ev.eventType);
        return (
          <button
            key={ev.id}
            onClick={() => onJump(ev.timeSec)}
            className={`group relative overflow-hidden rounded-lg border px-2.5 py-2 text-left transition ${
              isCurrent
                ? 'border-white/20 bg-white/[0.05]'
                : 'border-white/5 bg-white/[0.02] hover:border-white/10 hover:bg-white/[0.04]'
            }`}
            style={{
              boxShadow: isCurrent
                ? `inset 3px 0 0 ${color}, 0 0 24px -8px ${color}88`
                : undefined,
            }}
          >
            <div className="flex items-center gap-1.5">
              <span
                style={{ color: isCurrent ? color : `${color}aa` }}
                className="transition"
              >
                {eventIcon(ev.eventType)}
              </span>
              <span
                className="text-[9.5px] font-semibold uppercase tracking-[0.14em] transition"
                style={{ color: isCurrent ? color : 'rgb(100,116,139)' }}
              >
                {eventLabel(ev.eventType)}
              </span>
              {ev.isPeak && (
                <span className="ml-auto rounded-sm bg-hot-500/20 px-1 text-[9px] font-bold text-hot-400">
                  PEAK
                </span>
              )}
            </div>
            <div className="mt-1 font-mono text-[10px] tabular-nums text-slate-500">
              {ev.timestamp}
            </div>
            <div
              className={`mt-0.5 truncate text-[12px] font-semibold transition ${
                isCurrent ? 'text-white' : 'text-slate-300 group-hover:text-white'
              }`}
            >
              {ev.title}
            </div>
          </button>
        );
      })}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Persona panel                                                             */
/* -------------------------------------------------------------------------- */

function currentReactionFor(
  ev: SceneEvent | null,
  id: PersonaId,
  data: ChartPoint[],
  currentTime: number,
): { engagement: number; emotion: string; quote: string; intent: Intent; note?: string } {
  const point = data[Math.min(data.length - 1, Math.floor(currentTime))];
  const liveEngagement = point ? point[id] : 30;
  if (ev) {
    const r = ev.reactions[id];
    return {
      engagement: liveEngagement,
      emotion: r.emotion,
      quote: r.quote,
      intent: r.intent,
      note: r.note,
    };
  }
  return {
    engagement: liveEngagement,
    emotion: 'Idle',
    quote: '—',
    intent: 'continue',
  };
}

function PersonaPanel({
  currentEvent,
  curveData,
  currentTime,
  peakActive,
  playing,
  onFocus,
  focused,
  muted,
  onToggleMute,
  onPlayVoice,
  playingId,
}: {
  currentEvent: SceneEvent | null;
  curveData: ChartPoint[];
  currentTime: number;
  peakActive: boolean;
  playing: boolean;
  onFocus: (id: PersonaId | null) => void;
  focused: PersonaId | null;
  muted: boolean;
  onToggleMute: () => void;
  onPlayVoice: (id: PersonaId, eventId: string, text?: string) => void;
  playingId: PersonaId | null;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: 0.08 }}
      className="card flex h-full flex-col overflow-hidden p-5"
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
            Live persona responses
          </div>
          <div className="mt-0.5 text-[15px] font-semibold text-white">
            Per-persona reading
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleMute}
            title={muted ? 'Unmute voices' : 'Mute voices'}
            aria-label={muted ? 'Unmute voices' : 'Mute voices'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
              muted
                ? 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
            }`}
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {personas.map((p) => {
          const r = currentReactionFor(currentEvent, p.id, curveData, currentTime);
          const isFocused = focused === p.id;
          const isSpeaking = playingId === p.id;
          return (
            <motion.div
              key={p.id}
              layout
              whileHover={{ y: -1 }}
              role="button"
              tabIndex={0}
              aria-label={isFocused ? `Unfocus ${p.name}` : `Focus ${p.name}`}
              onClick={() => {
                if (isFocused) {
                  onFocus(null);
                } else {
                  onFocus(p.id);
                  // Fire the voice immediately — don't rely on the auto-play
                  // useEffect, which is gated on `playing`. A click is always
                  // user interaction, so autoplay policy is satisfied.
                  if (currentEvent) {
                    onPlayVoice(p.id, currentEvent.id, r.quote);
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).click();
                }
              }}
              className={`cursor-pointer rounded-xl border p-3 outline-none transition focus-visible:ring-2 focus-visible:ring-brand-400/60 ${
                isFocused
                  ? 'border-white/20 bg-white/[0.05]'
                  : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.04]'
              }`}
              style={{
                boxShadow: isFocused ? `0 0 0 1px ${p.color}66` : undefined,
              }}
            >
              <div className="flex items-center gap-3">
                <PersonaAvatar persona={p} size={36} active={isFocused} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-white">
                      {p.name}
                    </span>
                    <span
                      className="truncate rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: `${p.color}1f`,
                        color: p.color,
                      }}
                    >
                      {p.archetype}
                    </span>
                    <AnimatePresence>
                      {isSpeaking && (
                        <motion.div
                          initial={{ opacity: 0, width: 0 }}
                          animate={{ opacity: 1, width: 'auto' }}
                          exit={{ opacity: 0, width: 0 }}
                          className="overflow-hidden"
                        >
                          <SpeakingWaves color={p.color} />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                    <span>{r.emotion}</span>
                    <span className="h-1 w-1 rounded-full bg-slate-600" />
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      {intentIcon(r.intent)}
                      {intentLabel(r.intent)}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className="font-mono text-[15px] font-semibold tabular-nums"
                    style={{ color: p.color }}
                  >
                    <CountUp value={Math.round(r.engagement)} />
                  </div>
                  <div className="text-[10px] text-slate-500">Engagement</div>
                </div>
              </div>

              <div className="relative mt-2.5 h-1 overflow-hidden rounded-full bg-white/5">
                <motion.div
                  animate={{ width: `${Math.round(r.engagement)}%` }}
                  transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                  className="h-full rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${p.color}, ${p.color}aa)`,
                    boxShadow: `0 0 10px ${p.color}66`,
                  }}
                />
              </div>

              <AnimatePresence mode="wait">
                {(playing || isSpeaking) && (
                  <motion.div
                    key={`${p.id}-${currentEvent?.id ?? 'idle'}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="relative mt-2 rounded-r border-l-2 pl-2 py-0.5 text-[12px] italic leading-relaxed text-slate-300"
                    style={{
                      borderColor: isSpeaking ? p.color : `${p.color}66`,
                    }}
                  >
                    "{r.quote}"
                  </motion.div>
                )}
              </AnimatePresence>

              {r.note && (
                <div className="relative mt-1.5 inline-flex items-center gap-1 rounded-md bg-hot-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-hot-400">
                  <AlertTriangle className="h-3 w-3" /> {r.note}
                </div>
              )}
            </motion.div>
          );
        })}
      </div>

      <div className="divider my-5" />

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>Persona cohort · v2.4</span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          streaming
        </span>
      </div>

      <div className="mt-2 rounded-md border border-dashed border-white/10 bg-white/[0.02] px-2 py-1.5 text-[10.5px] leading-relaxed text-slate-500">
        Selected persona (highlighted) drives voice playback, synced to each
        detected scene beat. Click another to switch; click again to silence.
      </div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Persona engagement chart                                                  */
/* -------------------------------------------------------------------------- */

function PersonaChart({
  scene,
  data,
  currentTime,
  onSeek,
  focused,
  onFocus,
}: {
  scene: Scene;
  data: ChartPoint[];
  currentTime: number;
  onSeek: (t: number) => void;
  focused: PersonaId | null;
  onFocus: (id: PersonaId | null) => void;
}) {
  const peakEvent = scene.events.find((e) => e.isPeak) ?? scene.events[0];

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5 }}
      className="card mt-10 overflow-hidden p-5"
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
            Per-persona engagement curves
          </div>
          <h3 className="mt-1 text-lg font-semibold text-white">
            Engagement divergence by persona
          </h3>
          <p className="mt-1 text-[13px] text-slate-400">
            Click a persona to isolate. Click the curve to seek.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onFocus(null)}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
              focused === null
                ? 'border-white/25 bg-white/10 text-white'
                : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
            }`}
          >
            All
          </button>
          {personas.map((p) => {
            const on = focused === p.id;
            return (
              <button
                key={p.id}
                onClick={() => onFocus(on ? null : p.id)}
                className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] transition"
                style={{
                  borderColor: on ? p.color : 'rgba(255,255,255,0.1)',
                  backgroundColor: on ? `${p.color}22` : 'rgba(255,255,255,0.04)',
                  color: on ? p.color : 'rgba(148,163,184,0.9)',
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: p.color }}
                />
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-64 w-full cursor-crosshair">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            onClick={(state: any) => {
              if (state && state.activeLabel !== undefined) {
                onSeek(Number(state.activeLabel));
              }
            }}
          >
            <defs>
              {personas.map((p) => (
                <linearGradient
                  key={p.id}
                  id={`g-${p.id}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={p.color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={p.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis
              dataKey="t"
              tickFormatter={(v: number) => fmt(v)}
              stroke="rgba(148,163,184,0.6)"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
            />
            <YAxis
              domain={[0, 100]}
              stroke="rgba(148,163,184,0.6)"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={32}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'rgba(10,11,18,0.95)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 12,
                fontSize: 12,
                padding: '8px 10px',
              }}
              labelFormatter={(v: number) => `t · ${fmt(v)}`}
              formatter={(val: number, _: string, item: any) => {
                const id = item?.dataKey as PersonaId | undefined;
                const label = id ? personaById[id].name : '';
                return [`${val}/100`, label];
              }}
              cursor={{
                stroke: 'rgba(255,255,255,0.25)',
                strokeDasharray: '3 3',
              }}
            />
            {personas.map((p) => {
              const isDim = focused !== null && focused !== p.id;
              return (
                <Area
                  key={p.id}
                  type="monotone"
                  dataKey={p.id}
                  stroke={p.color}
                  strokeWidth={focused === p.id ? 3 : 1.8}
                  strokeOpacity={isDim ? 0.2 : 1}
                  fill={`url(#g-${p.id})`}
                  fillOpacity={isDim ? 0.08 : focused === p.id ? 0.6 : 0.35}
                  dot={false}
                  isAnimationActive={false}
                />
              );
            })}
            <ReferenceLine
              x={currentTime}
              stroke="rgba(255,255,255,0.8)"
              strokeDasharray="2 3"
              ifOverflow="extendDomain"
            />
            <ReferenceDot
              x={peakEvent.timeSec}
              y={92}
              r={6}
              fill="#ff5a4e"
              stroke="rgba(255,90,78,0.4)"
              strokeWidth={6}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 text-[11px] text-slate-500">
        <span className="mr-2 inline-flex items-center gap-1">
          <span className="h-1.5 w-6 rounded-full bg-white/40" /> playhead
        </span>
        <span className="mr-2 inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-hot-400" /> peak moment at{' '}
          {peakEvent.timestamp}
        </span>
      </div>
    </motion.section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Design Review                                                             */
/* -------------------------------------------------------------------------- */

function DesignReview({
  scene,
  onReport,
}: {
  scene: Scene;
  onReport: () => void;
}) {
  const dominant = personaById[scene.summary.dominantPersona];

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5 }}
      className="mt-10 grid gap-5 lg:grid-cols-5"
    >
      <div className="card p-5 lg:col-span-3">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-brand-400" />
          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
            Design review
          </div>
        </div>
        <h3 className="mt-1 text-2xl font-semibold leading-tight text-white">
          {scene.summary.verdict}
        </h3>
        <p className="mt-3 text-[14px] leading-relaxed text-slate-300">
          {scene.summary.summary}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-brand-400" />
            Dominant persona ·{' '}
            <span className="font-semibold text-white">
              {dominant.name}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-accent-400" />
            Widest spread ·{' '}
            <span className="font-semibold text-white">
              {scene.summary.crossPersonaSpread} pts
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-hot-400" />
            At ·{' '}
            <span className="font-mono font-semibold text-white">
              {scene.summary.highestSpreadAt}
            </span>
          </span>
        </div>

        <button
          onClick={onReport}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-gradient-to-br from-brand-500 to-accent-500 px-3.5 py-2 text-[13px] font-semibold text-white shadow-glow transition hover:brightness-110"
        >
          <Download className="h-4 w-4" /> Generate review report
        </button>
      </div>

      <div className="card p-5 lg:col-span-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-hot-400" />
          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
            Key findings
          </div>
        </div>
        <ul className="mt-3 space-y-2.5">
          {scene.findings.map((f, i) => {
            const tone = severityTone(f.severity);
            return (
              <motion.li
                key={f.id}
                initial={{ opacity: 0, x: -6 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.05 * i }}
                className="rounded-xl border border-white/5 bg-white/[0.02] p-3"
              >
                <div className="flex items-start gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider ${tone.chip}`}
                  >
                    {tone.icon}
                    {tone.label}
                  </span>
                  <span className="ml-auto font-mono text-[10.5px] text-slate-500">
                    {fmt(f.timeSec)}
                  </span>
                </div>
                <div className="mt-1.5 text-[13px] font-semibold leading-snug text-white">
                  {f.title}
                </div>
                <div className="mt-1.5 flex items-center gap-1">
                  {f.affected.map((id) => (
                    <PersonaAvatar
                      key={id}
                      persona={personaById[id]}
                      size={16}
                    />
                  ))}
                </div>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </motion.section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Reaction timeline                                                         */
/* -------------------------------------------------------------------------- */

function ReactionTimeline({
  events,
  currentEventId,
  onJump,
  focused,
}: {
  events: SceneEvent[];
  currentEventId: string | null;
  onJump: (t: number) => void;
  focused: PersonaId | null;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5 }}
      className="card mt-10 overflow-hidden p-5"
    >
      <div className="mb-5 flex items-end justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-brand-400" />
            <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
              Reaction timeline
            </div>
          </div>
          <h3 className="mt-1 text-lg font-semibold text-white">
            Per-persona response at each beat
          </h3>
          <p className="mt-1 text-[13px] text-slate-400">
            Click any row to jump the playhead.{' '}
            {focused
              ? `Showing ${personaById[focused].name}'s journey only.`
              : 'Showing every persona in the cohort.'}
          </p>
        </div>
        <span className="hidden rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 md:inline-flex">
          {events.length} scene beats
        </span>
      </div>

      <ol className="relative space-y-3 pl-6">
        <span className="absolute left-[9px] top-1 bottom-1 w-px bg-gradient-to-b from-white/20 via-white/10 to-transparent" />
        {events.map((ev) => {
          const active = currentEventId === ev.id;
          const shown = focused
            ? ([focused] as PersonaId[])
            : (personas.map((p) => p.id) as PersonaId[]);
          return (
            <motion.li
              key={ev.id}
              layout
              onClick={() => onJump(ev.timeSec)}
              whileHover={{ x: 2 }}
              className={`relative cursor-pointer rounded-xl border p-4 transition ${
                active
                  ? 'border-brand-500/40 bg-brand-500/10 shadow-glow'
                  : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.04]'
              }`}
            >
              <span
                className="absolute -left-[22px] top-5 grid h-4 w-4 place-items-center rounded-full border-2"
                style={{
                  background: active ? eventColor(ev.eventType) : '#0a0b12',
                  borderColor: eventColor(ev.eventType),
                  boxShadow: active
                    ? `0 0 16px ${eventColor(ev.eventType)}`
                    : undefined,
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] tabular-nums text-slate-400">
                  {ev.timestamp}
                </span>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                  style={{
                    backgroundColor: `${eventColor(ev.eventType)}20`,
                    color: eventColor(ev.eventType),
                  }}
                >
                  {eventIcon(ev.eventType)}
                  {eventLabel(ev.eventType)}
                </span>
                <span className="text-[12.5px] font-semibold text-white">
                  {ev.title}
                </span>
                {ev.isPeak && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-hot-400/40 bg-hot-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-hot-400">
                    <AlertTriangle className="h-3 w-3" /> Peak friction
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-[12.5px] leading-relaxed text-slate-400">
                {ev.description}
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {shown.map((id) => {
                  const p = personaById[id];
                  const r = ev.reactions[id];
                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-white/5 bg-white/[0.015] p-2.5"
                      style={{
                        borderLeft: `2px solid ${p.color}`,
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <PersonaAvatar persona={p} size={22} />
                        <span className="text-[12px] font-semibold text-white">
                          {p.name}
                        </span>
                        <span className="text-[10.5px] text-slate-500">
                          {r.emotion}
                        </span>
                        <span
                          className="ml-auto font-mono text-[11px] font-semibold"
                          style={{ color: p.color }}
                        >
                          {r.engagement}
                        </span>
                      </div>
                      <div className="mt-1 text-[11.5px] italic leading-relaxed text-slate-300">
                        "{r.quote}"
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-slate-400">
                        {intentIcon(r.intent)}
                        {intentLabel(r.intent)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.li>
          );
        })}
      </ol>
    </motion.section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Design Report modal                                                       */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/*  Upload modal (mock — no backend, just UX for demo)                        */
/* -------------------------------------------------------------------------- */

type UploadPhase = 'idle' | 'uploading' | 'analyzing' | 'done';

function UploadModal({
  open,
  onClose,
  onComplete,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}) {
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Reset on open
  useEffect(() => {
    if (open) {
      setPhase('idle');
      setProgress(0);
      setFileName(null);
      setDragOver(false);
    }
  }, [open]);

  // Esc closes — only while idle, so we don't abort mid-analysis
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase === 'idle') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, phase]);

  const handleFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      setFileName(file.name);
      setPhase('uploading');
      setProgress(0);

      // Fake upload progress (1.4s)
      let p = 0;
      const iv = window.setInterval(() => {
        p += 7 + Math.random() * 11;
        if (p >= 100) {
          window.clearInterval(iv);
          setProgress(100);
          // Pretend-analyze for 1s, then hand off to the real runPlaytest
          window.setTimeout(() => setPhase('analyzing'), 150);
          window.setTimeout(() => setPhase('done'), 1100);
          window.setTimeout(() => {
            onClose();
            onComplete();
          }, 1500);
        } else {
          setProgress(Math.min(99, p));
        }
      }, 75);
    },
    [onClose, onComplete],
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="upload"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-md"
          onClick={phase === 'idle' ? onClose : undefined}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="card w-full max-w-lg p-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <UploadCloud className="h-4 w-4 text-brand-400" />
                  <span className="text-[11px] uppercase tracking-[0.18em] text-slate-500">
                    Upload gameplay clip
                  </span>
                </div>
                <h3 className="mt-1 text-lg font-semibold text-white">
                  Analyze a new scene
                </h3>
                <p className="mt-1 text-[12px] text-slate-400">
                  MP4, MOV or WebM · ≤ 3 minutes · processed in-memory
                </p>
              </div>
              {phase === 'idle' && (
                <button
                  onClick={onClose}
                  className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {phase === 'idle' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFile(e.dataTransfer.files[0] ?? null);
                }}
                className={`mt-5 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
                  dragOver
                    ? 'border-brand-400 bg-brand-500/10'
                    : 'border-white/15 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.04]'
                }`}
              >
                <UploadCloud className="mx-auto h-10 w-10 text-slate-400" />
                <div className="mt-3 text-[14px] font-medium text-white">
                  Drop a clip here
                </div>
                <div className="mt-1 text-[12px] text-slate-500">or</div>
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-gradient-to-br from-brand-500 to-accent-500 px-4 py-2 text-[13px] font-semibold text-white shadow-glow transition hover:brightness-110">
                  Browse files
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    className="hidden"
                    onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                <div className="mt-4 text-[11px] leading-relaxed text-slate-500">
                  Clips are analyzed in-memory and not retained. Your source
                  footage is never stored or shared.
                </div>
              </div>
            ) : (
              <div className="mt-5 rounded-2xl border border-white/5 bg-white/[0.02] p-4">
                <div className="flex items-center gap-3">
                  <Film className="h-5 w-5 shrink-0 text-brand-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-white">
                      {fileName}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {phase === 'uploading' &&
                        `Uploading · ${Math.round(progress)}%`}
                      {phase === 'analyzing' &&
                        'Detecting scene beats and persona reactions…'}
                      {phase === 'done' && 'Complete · loading dashboard'}
                    </div>
                  </div>
                  {phase === 'analyzing' && (
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/10 border-t-brand-400" />
                  )}
                  {phase === 'done' && (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  )}
                </div>
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/5">
                  <motion.div
                    animate={{
                      width: `${phase === 'uploading' ? progress : 100}%`,
                    }}
                    transition={{ duration: 0.15 }}
                    className="h-full rounded-full bg-gradient-to-r from-brand-500 to-accent-500"
                  />
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/*  Design Review Report modal                                                */
/* -------------------------------------------------------------------------- */

function ReportModal({
  scene,
  open,
  onClose,
  onJump,
}: {
  scene: Scene;
  open: boolean;
  onClose: () => void;
  onJump: (t: number) => void;
}) {
  const [shared, setShared] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) setShared(new Set());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Per-persona averages across the whole clip
  const personaStats = personas.map((p) => {
    const engagements = scene.events.map((e) => e.reactions[p.id].engagement);
    const avg = Math.round(
      engagements.reduce((s, n) => s + n, 0) / engagements.length,
    );
    const peak = Math.max(...engagements);
    return { persona: p, avg, peak };
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="report"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="card relative w-full max-w-4xl overflow-hidden p-0 max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-white/5 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Download className="h-4 w-4 text-brand-400" />
                  <span className="text-[11px] uppercase tracking-[0.18em] text-slate-500">
                    Design review report
                  </span>
                </div>
                <div className="mt-1 font-mono text-[13px] text-slate-400">
                  {scene.filename} · {Math.round(scene.durationSec)}s · {scene.events.length} scene beats
                </div>
              </div>
              <button
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Verdict */}
              <div className="px-6 pt-6 pb-5">
                <h2 className="text-balance text-[26px] font-bold leading-tight text-white">
                  {scene.summary.verdict}
                </h2>
                <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-slate-300">
                  {scene.summary.summary}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Users className="h-3.5 w-3.5 text-brand-400" />
                    Dominant ·{' '}
                    <span className="font-semibold text-white">
                      {personaById[scene.summary.dominantPersona].name}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Activity className="h-3.5 w-3.5 text-accent-400" />
                    Widest spread ·{' '}
                    <span className="font-semibold text-white">
                      {scene.summary.crossPersonaSpread} pts
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <AlertTriangle className="h-3.5 w-3.5 text-hot-400" />
                    At ·{' '}
                    <span className="font-mono font-semibold text-white">
                      {scene.summary.highestSpreadAt}
                    </span>
                  </span>
                </div>
              </div>

              {/* Persona averages strip */}
              <div className="px-6 pb-5">
                <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">
                  Per-persona engagement
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {personaStats.map(({ persona: p, avg, peak }) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/5 bg-white/[0.02] p-3"
                      style={{
                        boxShadow: `inset 3px 0 0 0 ${p.color}`,
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <PersonaAvatar persona={p} size={28} />
                        <div className="min-w-0">
                          <div className="truncate text-[12.5px] font-semibold text-white">
                            {p.name}
                          </div>
                          <div className="truncate text-[10.5px] text-slate-500">
                            {p.archetype}
                          </div>
                        </div>
                        <div
                          className="ml-auto text-right font-mono text-[18px] font-semibold tabular-nums"
                          style={{ color: p.color }}
                        >
                          {avg}
                        </div>
                      </div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/5">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${avg}%`,
                            background: `linear-gradient(90deg, ${p.color}, ${p.color}88)`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                        <span>avg</span>
                        <span>peak {peak}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Findings */}
              <div className="px-6 pb-6">
                <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">
                  Key findings · prioritized by impact
                </div>
                <ul className="mt-3 space-y-3">
                  {scene.findings.map((f, i) => {
                    const tone = severityTone(f.severity);
                    const isShared = shared.has(f.id);
                    return (
                      <motion.li
                        key={f.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.04 * i, duration: 0.3 }}
                        className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 transition hover:border-white/10 hover:bg-white/[0.04]"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider ${tone.chip}`}
                          >
                            {tone.icon}
                            {tone.label}
                          </span>
                          <button
                            onClick={() => {
                              onJump(f.timeSec);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-300 transition hover:bg-white/10"
                            title="Jump to this moment"
                          >
                            @ {fmt(f.timeSec)}
                          </button>
                          <div className="flex items-center -space-x-1.5">
                            {f.affected.map((id) => (
                              <PersonaAvatar
                                key={id}
                                persona={personaById[id]}
                                size={18}
                              />
                            ))}
                          </div>
                          <span className="text-[10.5px] text-slate-500">
                            {f.affected
                              .map((id) => personaById[id].name)
                              .join(' · ')}
                          </span>
                        </div>

                        <h4 className="mt-2.5 text-[15px] font-semibold leading-snug text-white">
                          {f.title}
                        </h4>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
                          {f.body}
                        </p>

                        <div className="mt-3 flex items-start gap-3 rounded-xl border border-brand-400/20 bg-brand-500/[0.06] p-3">
                          <span className="mt-0.5 inline-flex h-5 items-center rounded-md bg-brand-500/20 px-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-400">
                            Fix
                          </span>
                          <p className="flex-1 text-[13px] leading-relaxed text-slate-200">
                            {f.fix}
                          </p>
                          <button
                            onClick={() =>
                              setShared((s) => new Set(s).add(f.id))
                            }
                            disabled={isShared}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                              isShared
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-white/5 text-slate-200 hover:bg-white/10'
                            }`}
                          >
                            {isShared ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Filed
                              </>
                            ) : (
                              <>
                                <Rocket className="h-3.5 w-3.5" /> File ticket
                              </>
                            )}
                          </button>
                        </div>
                      </motion.li>
                    );
                  })}
                </ul>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-white/5 bg-white/[0.02] px-6 py-3 text-[12px] text-slate-400">
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-brand-400" />
                Regenerated by GPT on every playtest re-run
              </span>
              <div className="flex items-center gap-2">
                <button className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[12px] text-slate-200 transition hover:bg-white/10">
                  <Copy className="h-3.5 w-3.5" /> Copy markdown
                </button>
                <button className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-brand-500 to-accent-500 px-3 py-1.5 text-[12px] font-semibold text-white shadow-glow transition hover:brightness-110">
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/*  Clip switcher                                                             */
/* -------------------------------------------------------------------------- */

function ClipSwitcher({
  scenes,
  activeId,
  onSelect,
}: {
  scenes: Scene[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.03] p-1 text-[12px]">
      {scenes.map((s, i) => {
        const active = s.id === activeId;
        return (
          <button
            key={s.id}
            onClick={() => {
              if (s.id !== activeId) onSelect(s.id);
            }}
            className={`relative inline-flex items-center gap-2 rounded-md px-3 py-1.5 transition ${
              active
                ? 'bg-white/10 text-white shadow-glow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            aria-pressed={active}
          >
            <span
              className={`grid h-5 w-5 place-items-center rounded text-[10px] font-bold ${
                active
                  ? 'bg-gradient-to-br from-brand-500 to-accent-500 text-white'
                  : 'bg-white/5 text-slate-400'
              }`}
            >
              {i + 1}
            </span>
            <span className="font-semibold">{s.shortTitle}</span>
            <span className="hidden font-mono text-[10.5px] text-slate-500 sm:inline">
              · {s.events.length}b
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  App                                                                       */
/* -------------------------------------------------------------------------- */

export default function App() {
  // Which clip is active. Switching clips resets playback state but keeps
  // focused persona and mute preference.
  const [activeSceneId, setActiveSceneId] = useState<string>(scenes[0].id);
  const scene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) ?? scenes[0],
    [activeSceneId],
  );

  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [revealedEvents, setRevealedEvents] = useState<Set<string>>(
    new Set(scene.events.map((e) => e.id)),
  );
  const [scanLogs, setScanLogs] = useState<LogLine[]>([]);
  const [reportOpen, setReportOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  // Default to Jake (talkative) so audio fires immediately when the user
  // hits play — no need to manually click a persona to "wake up" voices.
  const [focused, setFocused] = useState<PersonaId | null>('talkative');
  const [muted, setMuted] = useState(false);
  // Becomes true once the <video> element has enough data to start.
  // Used to gate voice auto-play so personas don't speak before the
  // video can actually render its first frame.
  const [videoReady, setVideoReady] = useState(false);
  // Real runtime duration reported by the <video> element via
  // onLoadedMetadata. Falls back to the per-scene durationSec if the
  // browser can't read it yet. Keeps progress bar / timestamp / seek
  // bounds in sync with the actual clip length.
  const [videoDuration, setVideoDuration] = useState(
    scene.durationSec ?? DEFAULT_VIDEO_DURATION,
  );

  const logIdRef = useRef(0);
  const curveData = usePersonaCurves(scene);
  const videoRef = useRef<HTMLVideoElement>(null);

  // On scene change: pause, rewind, reveal all beats for the new clip, clear
  // logs and the video-ready gate (new video element will re-fire loadedmetadata).
  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setAnalyzing(false);
    setScanProgress(0);
    setRevealedEvents(new Set(scene.events.map((e) => e.id)));
    setScanLogs([]);
    setVideoReady(false);
    setVideoDuration(scene.durationSec ?? DEFAULT_VIDEO_DURATION);
    const v = videoRef.current;
    if (v) {
      try {
        v.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }, [scene]);

  const pushScanLog = useCallback(
    (level: LogLine['level'], msg: string) => {
      logIdRef.current += 1;
      setScanLogs((prev) => [
        ...prev,
        { id: logIdRef.current, t: clockNow(), level, msg },
      ]);
    },
    [],
  );

  // Playback is now driven by the real <video> element; VideoPlayer polls
  // videoRef.current.currentTime via rAF and calls back with onTimeUpdate.

  const currentEvent = useMemo<SceneEvent | null>(() => {
    const passed = scene.events.filter((e) => currentTime + 0.25 >= e.timeSec);
    if (passed.length === 0) return null;
    return passed[passed.length - 1];
  }, [currentTime, scene]);

  const voice = usePersonaVoice({
    sceneId: scene.id,
    currentEventId: currentEvent?.id ?? null,
    focused,
    muted,
    // Voice auto-play requires: (1) user intends to play, (2) not in scan,
    // (3) video element has loaded enough to actually render. That last
    // one prevents the common "persona speaks before video starts" race.
    playing: playing && !analyzing && videoReady,
    mock: false, // load /audio/{sceneId}/{persona}_{event}.mp3 (generated by ElevenLabs)
    getText: (personaId, eventId) => {
      const ev = scene.events.find((e) => e.id === eventId);
      return ev?.reactions[personaId]?.quote ?? null;
    },
  });

  // Report modal is opened by handleVideoEnded (on real <video> ended event),
  // which is more reliable than polling currentTime against scene.durationSec.

  const peakEvent = scene.events.find((e) => e.isPeak) ?? scene.events[0];
  const peakActive =
    !analyzing &&
    currentTime >= peakEvent.timeSec - 0.5 &&
    currentTime <= peakEvent.timeSec + 3;

  const togglePlay = useCallback(() => {
    if (analyzing) return;
    const v = videoRef.current;
    if (!v) return;
    // If we're at the end, rewind before playing
    if (v.ended || currentTime >= videoDuration - 0.05) {
      v.currentTime = 0;
      setCurrentTime(0);
    }
    // Optimistic update — button UI reflects the intent immediately.
    // A useEffect below will call v.play()/v.pause() on the element.
    setPlaying((p) => !p);
  }, [analyzing, currentTime, videoDuration]);

  const seek = useCallback(
    (t: number) => {
      const v = videoRef.current;
      const clamped = Math.max(0, Math.min(videoDuration, t));
      setCurrentTime(clamped);
      if (v && v.readyState >= 1) {
        try {
          v.currentTime = clamped;
        } catch {
          /* ignore — video will catch up when ready */
        }
      }
    },
    [videoDuration],
  );

  const handleVideoEnded = useCallback(() => {
    setPlaying(false);
    window.setTimeout(() => setReportOpen(true), 600);
  }, []);

  const runPlaytest = useCallback(() => {
    if (analyzing) return;
    setAnalyzing(true);
    setPlaying(false);
    setCurrentTime(0);
    setScanProgress(0);
    setRevealedEvents(new Set());
    setScanLogs([]);
    const v = videoRef.current;
    if (v) {
      try {
        v.currentTime = 0;
      } catch {
        /* not ready yet */
      }
    }

    pushScanLog('info', `loading ${scene.filename} …`);
    pushScanLog(
      'info',
      `decoded ${Math.round(scene.durationSec * 30)} frames @ 30fps`,
    );
    pushScanLog('info', 'loading persona cohort · v2.4');

    // Distribute one reveal per event across the first ~80% of scan time,
    // then append two tail log lines for the simulating / generating phases.
    const events = scene.events;
    const eventWindow = SCAN_DURATION_MS - 600; // leave 600ms for tail logs
    const step = Math.max(120, Math.floor(eventWindow / (events.length + 1)));
    const milestones: Array<{ at: number; run: () => void }> = events.map(
      (ev, i) => ({
        at: 280 + i * step,
        run: () => {
          setRevealedEvents((s) => new Set(s).add(ev.id));
          pushScanLog(
            ev.isPeak ? 'peak' : 'detect',
            `${ev.isPeak ? '★ ' : ''}detected ${ev.eventType} @ ${ev.timestamp} · ${ev.title}`,
          );
        },
      }),
    );
    milestones.push(
      {
        at: 280 + events.length * step,
        run: () =>
          pushScanLog('info', 'simulating per-persona engagement curves'),
      },
      {
        at: 280 + events.length * step + 180,
        run: () =>
          pushScanLog(
            'info',
            `generating design review · ${scene.findings.length} findings`,
          ),
      },
    );

    const start = performance.now();
    let idx = 0;
    const frame = () => {
      const elapsed = performance.now() - start;
      const p = Math.min(100, (elapsed / SCAN_DURATION_MS) * 100);
      setScanProgress(p);
      while (idx < milestones.length && elapsed >= milestones[idx].at) {
        milestones[idx].run();
        idx += 1;
      }
      if (elapsed < SCAN_DURATION_MS) {
        requestAnimationFrame(frame);
      } else {
        pushScanLog('ok', 'playtest complete · streaming reactions');
        setAnalyzing(false);
        setPlaying(true);
      }
    };
    requestAnimationFrame(frame);
  }, [analyzing, pushScanLog, scene]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'r') {
        runPlaytest();
      } else if (e.key.toLowerCase() === 'e') {
        setReportOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, runPlaytest]);

  return (
    <div className="min-h-screen text-slate-100">
      <Header
        onRun={runPlaytest}
        analyzing={analyzing}
        onReport={() => setReportOpen(true)}
      />

      <Hero />

      <section id="demo" className="mx-auto max-w-7xl px-6 pb-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
              Scene analysis
            </div>
            <h2 className="mt-1 font-mono text-[22px] font-semibold text-white">
              {scene.filename}
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-400">
              {scene.subtitle} · analyzed across active persona cohort
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ClipSwitcher
              scenes={scenes}
              activeId={scene.id}
              onSelect={setActiveSceneId}
            />
            <button
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-slate-200 transition hover:border-white/20 hover:bg-white/10"
            >
              <UploadCloud className="h-3.5 w-3.5 text-brand-400" />
              Upload new clip
            </button>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <VideoPlayer
              scene={scene}
              videoRef={videoRef}
              currentTime={currentTime}
              duration={videoDuration}
              playing={playing}
              peakActive={peakActive}
              currentEvent={currentEvent}
              analyzing={analyzing}
              speaking={voice.playingId !== null}
              scanProgress={scanProgress}
              revealedEvents={revealedEvents}
              scanLogs={scanLogs}
              onToggle={togglePlay}
              onSeek={seek}
              onTimeUpdate={setCurrentTime}
              onVideoEnded={handleVideoEnded}
              onVideoReady={() => setVideoReady(true)}
              onDurationChange={setVideoDuration}
            />
            <BeatStrip
              events={scene.events}
              currentEventId={currentEvent?.id ?? null}
              onJump={seek}
            />
          </div>
          <div className="lg:col-span-2">
            <PersonaPanel
              currentEvent={currentEvent}
              curveData={curveData}
              currentTime={currentTime}
              peakActive={peakActive}
              playing={playing && !analyzing}
              onFocus={setFocused}
              focused={focused}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onPlayVoice={(personaId, eventId, text) =>
                voice.play(personaId, eventId, text)
              }
              playingId={voice.playingId}
            />
          </div>
        </div>

        <PersonaChart
          scene={scene}
          data={curveData}
          currentTime={currentTime}
          onSeek={seek}
          focused={focused}
          onFocus={setFocused}
        />
        <DesignReview scene={scene} onReport={() => setReportOpen(true)} />
        <ReactionTimeline
          events={scene.events}
          currentEventId={currentEvent?.id ?? null}
          onJump={(t) => {
            seek(t);
            setPlaying(true);
          }}
          focused={focused}
        />
      </section>

      <footer className="mt-16 border-t border-white/5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-[12px] text-slate-500">
          <div className="flex items-center gap-2">
            <Logo />
          </div>
          <div className="flex items-center gap-4">
            <span>© {new Date().getFullYear()} CasterAI Labs</span>
            <span className="hidden md:inline">·</span>
            <span>Synthetic playtesting for game studios</span>
          </div>
        </div>
      </footer>

      <ReportModal
        scene={scene}
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onJump={(t) => {
          seek(t);
          if (!playing) setPlaying(true);
        }}
      />

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onComplete={runPlaytest}
      />
    </div>
  );
}
