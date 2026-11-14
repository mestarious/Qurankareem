/**
 * Premium Web Audio Synthesizer for offline sound generation.
 * Generates custom binaural focus tones, breathing cues, and alarm chimes without external files.
 */

let audioCtx: AudioContext | null = null;
let soundEnabled = true;
// ── File-based sound playback ─────────────────────────────────────
const SOUND_FILES: Partial<Record<string, string>> = {
  awakening:    '/sounds/awakening.mp3',
  uplifting:    '/sounds/uplifting.mp3',
  azan_makkah:  '/sounds/azan_makkah.mp3',
  azan_madinah: '/sounds/azan_madinah.mp3',
  azan_aqsa:    '/sounds/azan_aqsa.mp3',
  azan_egypt:   '/sounds/azan_egypt.mp3',
  azan_fajr:    '/sounds/azan_fajr.mp3',
};

let alarmAudio: HTMLAudioElement | null = null;

function playAlarmFile(file: string, loop = true): void {
  stopAlarmFile();
  alarmAudio = new Audio(file);
  alarmAudio.loop = loop;
  alarmAudio.volume = 1.0;
  alarmAudio.play().catch(() => {});
}

function stopAlarmFile(): void {
  if (alarmAudio) {
    try { alarmAudio.pause(); alarmAudio.currentTime = 0; } catch {}
    alarmAudio = null;
  }
}

// ── Web Audio context helper ──────────────────────────────────────
function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const AC = (window.AudioContext || (window as any).webkitAudioContext);
      if (!AC) return null;
      audioCtx = new AC();
    }
    return audioCtx;
  } catch { return null; }
}

async function ensureCtxReady(): Promise<AudioContext | null> {
  const ctx = ensureCtx();
  if (!ctx) return null;
  try {
    if (ctx.state === 'suspended') await ctx.resume();
  } catch {}
  return ctx.state === 'running' ? ctx : null;
}

/** Enable/disable all synthesized + file sounds globally. */
export function setSoundEnabled(on: boolean): void {
  soundEnabled = on;
  if (!on) { stopAlarmFile(); stopAlarmChime(); stopFocusSound(); }
}

/** Read the global sound switch (used by the journal ambience engine). */
export function isSoundEnabled(): boolean {
  return soundEnabled;
}

// ── Simple synth tone helper ──────────────────────────────────────
function tone(freq: number, durationMs: number, type: OscillatorType = 'sine',
              gain = 0.18, when = 0): void {
  const ctx = ensureCtx();
  if (!ctx || !soundEnabled) return;
  if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); }
  try {
    const osc = ctx.createOscillator();
    const g   = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + when;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durationMs / 1000);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + durationMs / 1000 + 0.02);
  } catch {}
}

// ── Coin reward chime ─────────────────────────────────────────────
export function playCoinSound(): void {
  if (!soundEnabled) return;
  tone(987.77, 90, 'triangle', 0.16, 0);     // B5
  tone(1318.51, 140, 'triangle', 0.16, 0.08); // E6
}

// ── Ambient loop (journal writing / steps walk) ───────────────────
let focusNodes: { osc: OscillatorNode; gain: GainNode }[] = [];

export function startFocusSound(sound?: string): void {
  stopFocusSound();
  if (!soundEnabled) return;
  // File-backed ambiences (rain, etc.)
  if (sound && SOUND_FILES[sound]) {
    try {
      const focusAudio = new Audio(SOUND_FILES[sound]!);
      focusAudio.loop = true;
      focusAudio.volume = 0.55;
      focusAudio.play().catch(() => {});
      alarmAudio = focusAudio;
      return;
    } catch {}
  }
  // WebAudio binaural tones — must await context resume on Android
  const baseFreq = sound === '40hz' ? 200 : 250; // carrier; beat = baseFreq vs baseFreq+40/60
  const beatFreq = sound === '60hz' ? 60 : 40;
  ensureCtxReady().then(ctx => {
    if (!ctx || !soundEnabled) return;
    // Left channel: carrier; Right channel: carrier + beat frequency
    const freqPairs: [number, number][] = [[baseFreq, baseFreq + beatFreq], [baseFreq * 2, baseFreq * 2 + beatFreq]];
    freqPairs.forEach(([f1, f2]) => {
      try {
        const merger = ctx.createChannelMerger(2);
        merger.connect(ctx.destination);

        [f1, f2].forEach((freq, ch) => {
          const osc = ctx.createOscillator();
          const g   = ctx.createGain();
          const splitter = ctx.createChannelSplitter(1);
          osc.type = 'sine';
          osc.frequency.value = freq;
          g.gain.setValueAtTime(0.0001, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 1.5);
          osc.connect(g);
          g.connect(merger, 0, ch % 2);
          osc.start();
          focusNodes.push({ osc, gain: g });
          void splitter;
        });
      } catch {}
    });
  });
}

export function stopFocusSound(): void {
  const ctx = audioCtx;
  focusNodes.forEach(({ osc, gain }) => {
    try {
      if (ctx) {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
        osc.stop(ctx.currentTime + 0.45);
      } else {
        osc.stop();
      }
    } catch {}
  });
  focusNodes = [];
  // Also stop any file-backed ambience started above.
  stopAlarmFile();
}

// ── Alarm preview chime (used by the alarm/commitment editors) ────
let chimeOsc: { stop: () => void } | null = null;

export function startAlarmChime(sound?: string): void {
  stopAlarmChime();
  if (!soundEnabled) return;
  // Prefer the real sound file so the preview matches what will actually ring.
  if (sound && SOUND_FILES[sound]) {
    playAlarmFile(SOUND_FILES[sound]!, true);
    return;
  }
  // Fallback: a looping synthesized two-note alarm pattern.
  const ctx = ensureCtx();
  if (!ctx) return;
  let stopped = false;
  const loop = () => {
    if (stopped) return;
    tone(880, 240, 'square', 0.22, 0);
    tone(660, 240, 'square', 0.22, 0.26);
  };
  loop();
  const id = window.setInterval(loop, 700);
  chimeOsc = { stop: () => { stopped = true; window.clearInterval(id); } };
}

export function stopAlarmChime(): void {
  if (chimeOsc) { try { chimeOsc.stop(); } catch {} chimeOsc = null; }
  stopAlarmFile();
}

// ── Offline text-to-speech ────────────────────────────────────────
// IMPORTANT: the Android System WebView does NOT implement the Web Speech API —
// window.speechSynthesis exists but silently produces no audio inside the app.
// On device we therefore route ALL speech through the native TextToSpeech
// engine (AppBlocker.speak). The web path below is only for browser dev.

function isNativeApp(): boolean {
  try {
    // Set by Capacitor when running inside the Android/iOS shell.
    return !!(window as any).Capacitor?.isNativePlatform?.();
  } catch { return false; }
}

function nativeSpeak(text: string): void {
  import('../plugins/AzanNative').then(({ default: AppBlocker }) => {
    AppBlocker.speak({ text }).catch(() => {});
  }).catch(() => {});
}

function webSpeak(text: string, delayMs: number): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const doSpeak = () => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.9; u.pitch = 1.0; u.volume = 1.0; u.lang = 'en-US';
        const voices = synth.getVoices();
        const eng = voices.find(v => v.lang.startsWith('en') && v.localService)
          || voices.find(v => v.lang.startsWith('en')) || null;
        if (eng) u.voice = eng;
        synth.speak(u);
      } catch {}
    };
    if (delayMs > 0) setTimeout(doSpeak, delayMs); else doSpeak();
  } catch {}
}

/** Speak from a USER GESTURE handler (preview buttons). */
export function speakNow(text: string): void {
  if (!soundEnabled) return;
  if (isNativeApp()) { nativeSpeak(text); return; }
  webSpeak(text, 0);
}

/** Speak from a NON-GESTURE context (alarm firing, interval callback). */
export function speakOffline(text: string): void {
  if (!soundEnabled) return;
  if (isNativeApp()) { nativeSpeak(text); return; }
  // Web-only: 120ms gap after cancel() avoids Chrome dropping the utterance.
  webSpeak(text, 120);
}

/** Stop any in-progress speech (native + web). */
export function stopSpeak(): void {
  if (isNativeApp()) {
    import('../plugins/AzanNative').then(({ default: AppBlocker }) => {
      AppBlocker.stopSpeak().catch(() => {});
    }).catch(() => {});
  }
  try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch {}
}

