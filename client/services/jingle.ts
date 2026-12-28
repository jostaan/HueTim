import { AUDIO_SAMPLE_RATE, BASE_SPEED } from '../config/app.ts';

export const JINGLE_DURATION_SEC = 1.45;
export const JINGLE_SAMPLE_RATE = AUDIO_SAMPLE_RATE;

interface JingleNote {
  freqHz: number;
  startSec: number;
  durationSec: number;
  gain: number;
}

const SCOUT_CHIME_NOTES: readonly JingleNote[] = [
  { freqHz: 523.25, startSec: 0.0, durationSec: 0.42, gain: 0.24 }, // C5
  { freqHz: 659.25, startSec: 0.24, durationSec: 0.46, gain: 0.26 }, // E5
  { freqHz: 783.99, startSec: 0.48, durationSec: 0.92, gain: 0.28 }, // G5
];

export function generateJingleSamples(
  sampleRate: number = JINGLE_SAMPLE_RATE,
  durationSec: number = JINGLE_DURATION_SEC
): Float32Array {
  const totalSamples = Math.max(1, Math.round(sampleRate * durationSec));
  const out = new Float32Array(totalSamples);
  const attackSec = 0.045;

  for (const note of SCOUT_CHIME_NOTES) {
    const startIdx = Math.max(0, Math.floor(note.startSec * sampleRate));
    const endIdx = Math.min(
      totalSamples,
      Math.floor((note.startSec + note.durationSec) * sampleRate)
    );
    const noteSamples = Math.max(1, endIdx - startIdx);

    for (let i = startIdx; i < endIdx; i += 1) {
      const localSec = (i - startIdx) / sampleRate;
      const progress = (i - startIdx) / noteSamples;

      const attackEnv =
        localSec < attackSec ? Math.min(1, localSec / attackSec) : 1;
      const decayEnv = Math.pow(Math.max(0, 1 - progress), 1.65);
      const env = attackEnv * decayEnv;

      // Soft warm tone (fundamental + gentle 2nd harmonic)
      const fundamental = Math.sin(2 * Math.PI * note.freqHz * localSec);
      const overtone = 0.18 * Math.sin(4 * Math.PI * note.freqHz * localSec);
      out[i] += note.gain * env * (fundamental + overtone);
    }
  }

  // Clamp safely and guarantee trailing silence
  for (let i = 0; i < totalSamples; i += 1) {
    if (out[i] > 0.85) out[i] = 0.85;
    if (out[i] < -0.85) out[i] = -0.85;
  }
  const fadeTailSamples = Math.min(totalSamples, Math.round(sampleRate * 0.04));
  for (let i = 0; i < fadeTailSamples; i += 1) {
    const idx = totalSamples - 1 - i;
    out[idx] *= i / Math.max(1, fadeTailSamples);
  }

  return out;
}

export function encodeFloat32ToWavBytes(
  samples: Float32Array,
  sampleRate: number = JINGLE_SAMPLE_RATE
): Uint8Array {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const pcm16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, pcm16, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export async function renderJingleWavBytes(): Promise<Uint8Array> {
  const OfflineCtx =
    typeof window !== 'undefined'
      ? (window.OfflineAudioContext ??
          (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
            .webkitOfflineAudioContext)
      : undefined;

  if (!OfflineCtx) {
    return encodeFloat32ToWavBytes(
      generateJingleSamples(JINGLE_SAMPLE_RATE, JINGLE_DURATION_SEC),
      JINGLE_SAMPLE_RATE
    );
  }

  try {
    const length = Math.round(JINGLE_SAMPLE_RATE * JINGLE_DURATION_SEC);
    const ctx = new OfflineCtx(1, length, JINGLE_SAMPLE_RATE);

    for (const note of SCOUT_CHIME_NOTES) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freqHz, note.startSec);

      const attackEnd = note.startSec + 0.045;
      const noteEnd = note.startSec + note.durationSec;

      gain.gain.setValueAtTime(0.0001, note.startSec);
      gain.gain.linearRampToValueAtTime(note.gain, attackEnd);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.startSec);
      osc.stop(noteEnd + 0.02);
    }

    const rendered = await ctx.startRendering();
    const channelData = rendered.getChannelData(0);
    return encodeFloat32ToWavBytes(channelData, JINGLE_SAMPLE_RATE);
  } catch {
    return encodeFloat32ToWavBytes(
      generateJingleSamples(JINGLE_SAMPLE_RATE, JINGLE_DURATION_SEC),
      JINGLE_SAMPLE_RATE
    );
  }
}

export interface RenderedJingleTrack {
  bytes: Uint8Array;
  url: string;
  durationMs: number;
}

let cachedJinglePromise: Promise<RenderedJingleTrack> | null = null;

export function getOrCreatePodcastJingle(): Promise<RenderedJingleTrack> {
  if (!cachedJinglePromise) {
    cachedJinglePromise = renderJingleWavBytes().then((bytes) => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      return {
        bytes,
        url,
        durationMs: Math.round(JINGLE_DURATION_SEC * 1000),
      };
    });
  }
  return cachedJinglePromise;
}

let sampleAudioEl: HTMLAudioElement | null = null;
let sampleAudioUrl: string | null = null;

export function applyPitchPreservedSpeed(
  audio: HTMLAudioElement,
  rate: number
): void {
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  audio.preservesPitch = true;
  const vendor = audio as unknown as {
    webkitPreservesPitch?: boolean;
    mozPreservesPitch?: boolean;
  };
  vendor.webkitPreservesPitch = true;
  vendor.mozPreservesPitch = true;
}

export async function playSampleAudioBytes(
  mp3Bytes: Uint8Array,
  rate: number = BASE_SPEED,
  onEnded?: () => void
): Promise<void> {
  if (typeof Audio === 'undefined') {
    return;
  }
  if (!sampleAudioEl) {
    sampleAudioEl = new Audio();
  }
  sampleAudioEl.pause();
  if (sampleAudioUrl) {
    URL.revokeObjectURL(sampleAudioUrl);
    sampleAudioUrl = null;
  }
  const copy = new Uint8Array(mp3Bytes.byteLength);
  copy.set(mp3Bytes);
  const blob = new Blob([copy.buffer], { type: 'audio/mpeg' });
  sampleAudioUrl = URL.createObjectURL(blob);
  sampleAudioEl.src = sampleAudioUrl;
  applyPitchPreservedSpeed(sampleAudioEl, rate);
  sampleAudioEl.onended = () => {
    onEnded?.();
  };
  sampleAudioEl.onerror = () => {
    onEnded?.();
  };
  await sampleAudioEl.play();
}

export function stopSampleAudio(): void {
  if (sampleAudioEl) {
    sampleAudioEl.pause();
    sampleAudioEl.currentTime = 0;
  }
}
