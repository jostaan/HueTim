import lamejs from '@breezystack/lamejs';
import {
  decodeTrackAudioBuffer,
  getBgmTrack,
  getIntroTrack,
} from './podcastAudioLibrary.ts';
import { downloadMp3Bytes } from './segmentedPlayer.ts';

export interface PodcastMixSettings {
  introId: string;
  bgmId: string;
  voiceVolume: number; // 0.0 to 1.0 (default 1.0)
  bgmVolume: number; // 0.0 to 1.0 (default 0.25)
}

export const DEFAULT_MIX_SETTINGS: PodcastMixSettings = {
  introId: 'scout-call',
  bgmId: 'none',
  voiceVolume: 1.0,
  bgmVolume: 0.25,
};

export function float32ToInt16(floats: Float32Array): Int16Array {
  const pcm = new Int16Array(floats.length);
  for (let i = 0; i < floats.length; i += 1) {
    const s = Math.max(-1, Math.min(1, floats[i]));
    pcm[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return pcm;
}

export function encodePcm16ToWavBlob(
  pcmSamples: Int16Array,
  sampleRate: number
): Blob {
  const byteLength = pcmSamples.length * 2;
  const buffer = new ArrayBuffer(44 + byteLength);
  const view = new DataView(buffer);

  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + byteLength, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"

  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);

  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, byteLength, true);

  const pcmBytes = new Int16Array(buffer, 44, pcmSamples.length);
  pcmBytes.set(pcmSamples);

  return new Blob([buffer], { type: 'audio/wav' });
}

export function getIntroTrackAudioConfig(
  introId: string
): { url: string; durationMs: number } | null {
  if (!introId || introId === 'none') {
    return null;
  }
  const track = getIntroTrack(introId);
  if (track.id === 'none' || !track.fileUrl) {
    return null;
  }
  return {
    url: track.fileUrl,
    durationMs: Math.round(track.durationSec * 1000),
  };
}

export function encodeClientPcm16ToMp3(
  pcmSamples: Int16Array,
  sampleRate: number,
  kbps = 48
): Uint8Array {
  const encoder = new lamejs.Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152;
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  for (let i = 0; i < pcmSamples.length; i += blockSize) {
    const slice = pcmSamples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      const u8 = new Uint8Array(
        encoded.buffer,
        encoded.byteOffset,
        encoded.byteLength
      );
      chunks.push(u8);
      totalLength += u8.byteLength;
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    const u8 = new Uint8Array(
      flushed.buffer,
      flushed.byteOffset,
      flushed.byteLength
    );
    chunks.push(u8);
    totalLength += u8.byteLength;
  }

  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

// Controller for real-time background music playback during live listening
export class PodcastBgmController {
  private ctx: AudioContext | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private bgmId = 'none';
  private volume = 0.25;
  private isPlaying = false;
  private loadSeq = 0;

  constructor(initialBgmId = 'none', initialVolume = 0.25) {
    this.bgmId = initialBgmId;
    this.volume = Math.max(0, Math.min(1, initialVolume));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }
    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtxClass) {
      return null;
    }
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtxClass();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setBgmId(nextBgmId: string): void {
    if (this.bgmId === nextBgmId) {
      return;
    }
    this.bgmId = nextBgmId;
    if (this.isPlaying) {
      this.start(0.5);
    }
  }

  setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    if (this.gainNode && this.ctx && this.isPlaying) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  getBgmId(): string {
    return this.bgmId;
  }

  start(fadeSec = 1.2): void {
    if (this.bgmId === 'none') {
      this.stop(0.2);
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    this.stopCurrentSourceImmediate();

    const track = getBgmTrack(this.bgmId);
    if (track.id === 'none' || !track.fileUrl) {
      this.isPlaying = false;
      return;
    }

    const mySeq = ++this.loadSeq;
    this.isPlaying = true;

    void decodeTrackAudioBuffer(track, ctx)
      .then((audioBuffer) => {
        if (!audioBuffer || mySeq !== this.loadSeq || !this.isPlaying) {
          return;
        }
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.loop = true;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(
          this.volume,
          ctx.currentTime + Math.max(0.05, fadeSec)
        );

        source.connect(gain);
        gain.connect(ctx.destination);

        source.start();
        this.currentSource = source;
        this.gainNode = gain;
      })
      .catch(() => {
        if (mySeq === this.loadSeq) {
          this.isPlaying = false;
        }
      });
  }

  private stopCurrentSourceImmediate(): void {
    if (this.currentSource) {
      try {
        this.currentSource.stop();
        this.currentSource.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.currentSource = null;
    }
  }

  pause(fadeSec = 0.1): void {
    this.loadSeq += 1;
    if (!this.isPlaying) {
      return;
    }
    this.isPlaying = false;
    if (!this.gainNode || !this.ctx) {
      this.stopCurrentSourceImmediate();
      return;
    }

    const now = this.ctx.currentTime;
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, now);
    this.gainNode.gain.linearRampToValueAtTime(0, now + fadeSec);

    const srcToStop = this.currentSource;
    this.currentSource = null;

    setTimeout(() => {
      if (srcToStop) {
        try {
          srcToStop.stop();
          srcToStop.disconnect();
        } catch {
          // Ignore
        }
      }
    }, Math.round(fadeSec * 1000 + 50));
  }

  resume(fadeSec = 0.8): void {
    if (this.bgmId === 'none') {
      return;
    }
    this.start(fadeSec);
  }

  stop(fadeSec = 1.2): void {
    this.loadSeq += 1;
    this.isPlaying = false;
    if (!this.gainNode || !this.ctx) {
      this.stopCurrentSourceImmediate();
      return;
    }
    const now = this.ctx.currentTime;
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, now);
    this.gainNode.gain.linearRampToValueAtTime(0, now + Math.max(0.1, fadeSec));

    const sourceToStop = this.currentSource;
    this.currentSource = null;

    setTimeout(() => {
      if (sourceToStop) {
        try {
          sourceToStop.stop();
          sourceToStop.disconnect();
        } catch {
          // Ignore
        }
      }
    }, Math.round(fadeSec * 1000 + 100));
  }

  destroy(): void {
    this.stop(0.05);
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.currentSource = null;
    this.gainNode = null;
  }
}

export interface RenderPodcastMixOptions {
  speechMp3Bytes: Uint8Array;
  introId: string;
  bgmId: string;
  voiceVolume: number; // 0.0 to 1.0
  bgmVolume: number; // 0.0 to 1.0
  title: string;
  onProgress?: (progress: { percent: number; message: string }) => void;
}

// Renders the combined podcast audio file entirely in the browser using Web Audio API / OfflineAudioContext
export async function renderAndExportPodcastMix(
  options: RenderPodcastMixOptions
): Promise<void> {
  const {
    speechMp3Bytes,
    introId,
    bgmId,
    voiceVolume,
    bgmVolume,
    title,
    onProgress,
  } = options;

  if (speechMp3Bytes.byteLength === 0) {
    throw new Error('Chưa có âm thanh đọc để kết xuất.');
  }

  // Fast path: if neither intro nor BGM is selected and voice volume is 100%, export original directly
  if (
    introId === 'none' &&
    bgmId === 'none' &&
    Math.abs(voiceVolume - 1.0) < 0.01
  ) {
    downloadMp3Bytes(speechMp3Bytes, title);
    return;
  }

  onProgress?.({ percent: 10, message: 'Đang giải mã giọng đọc...' });

  const AudioCtxClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtxClass) {
    throw new Error('Trình duyệt không hỗ trợ Web Audio API để hòa âm.');
  }

  // Decode speech first to determine target sample rate (typically 24000 Hz or 44100/48000 Hz)
  const tempCtx = new AudioCtxClass();
  let speechBuffer: AudioBuffer;
  try {
    speechBuffer = await tempCtx.decodeAudioData(speechMp3Bytes.slice().buffer);
  } finally {
    if (tempCtx.state !== 'closed') {
      void tempCtx.close();
    }
  }

  const sampleRate = speechBuffer.sampleRate;
  const speechDuration = speechBuffer.duration;

  onProgress?.({
    percent: 30,
    message: 'Đang tải và giải mã nhạc hiệu, nhạc nền...',
  });

  const OfflineCtxClass =
    window.OfflineAudioContext ||
    (window as unknown as {
      webkitOfflineAudioContext: typeof OfflineAudioContext;
    }).webkitOfflineAudioContext;
  if (!OfflineCtxClass) {
    throw new Error('Trình duyệt không hỗ trợ OfflineAudioContext để hòa âm.');
  }

  // Use a short helper OfflineAudioContext at `sampleRate` so intro & BGM decode at exact matching rate
  const decodeHelperCtx = new OfflineCtxClass(1, 1, sampleRate);

  const introTrack = introId !== 'none' ? getIntroTrack(introId) : null;
  const introBuffer =
    introTrack && introTrack.id !== 'none'
      ? await decodeTrackAudioBuffer(introTrack, decodeHelperCtx)
      : null;
  const introDuration = introBuffer ? introBuffer.duration : 0;

  const bgmTrack = bgmId !== 'none' ? getBgmTrack(bgmId) : null;
  const bgmBuffer =
    bgmTrack && bgmTrack.id !== 'none'
      ? await decodeTrackAudioBuffer(bgmTrack, decodeHelperCtx)
      : null;

  const tailDuration = bgmBuffer ? 0.8 : 0.15;
  const totalDuration = introDuration + speechDuration + tailDuration;
  const totalLengthSamples = Math.ceil(totalDuration * sampleRate);

  const offlineCtx = new OfflineCtxClass(1, totalLengthSamples, sampleRate);

  // 1. Schedule Intro track (plays first from 0 to introDuration with smooth fade-in / fade-out)
  if (introBuffer && introDuration > 0) {
    const introSource = offlineCtx.createBufferSource();
    introSource.buffer = introBuffer;

    const introGain = offlineCtx.createGain();
    const attack = Math.min(0.15, introDuration * 0.1);
    const release = Math.min(0.6, introDuration * 0.22);

    introGain.gain.setValueAtTime(0, 0);
    introGain.gain.linearRampToValueAtTime(1.0, attack);
    introGain.gain.setValueAtTime(1.0, Math.max(attack, introDuration - release));
    introGain.gain.linearRampToValueAtTime(0, introDuration);

    introSource.connect(introGain);
    introGain.connect(offlineCtx.destination);
    introSource.start(0);
  }

  // 2. Schedule Speech (starts right after intro ends)
  const speechStart = introDuration;
  const speechSource = offlineCtx.createBufferSource();
  speechSource.buffer = speechBuffer;

  const speechGain = offlineCtx.createGain();
  speechGain.gain.value = Math.max(0, Math.min(1, voiceVolume));

  speechSource.connect(speechGain);
  speechGain.connect(offlineCtx.destination);
  speechSource.start(speechStart);

  // 3. Schedule Background Music (BGM - runs in parallel with speech, seamless loop, fade-in & fade-out)
  if (bgmBuffer) {
    const bgmSource = offlineCtx.createBufferSource();
    bgmSource.buffer = bgmBuffer;
    bgmSource.loop = true;

    const bgmGain = offlineCtx.createGain();
    const targetVolume = Math.max(0, Math.min(1, bgmVolume));
    const fadeInDur = 1.2;
    const fadeOutDur = 1.4;

    const bgmStart = speechStart;
    const bgmEnd = speechStart + speechDuration + tailDuration;

    bgmGain.gain.setValueAtTime(0, bgmStart);
    bgmGain.gain.linearRampToValueAtTime(targetVolume, bgmStart + fadeInDur);

    const fadeOutStart = Math.max(bgmStart + fadeInDur, bgmEnd - fadeOutDur);
    bgmGain.gain.setValueAtTime(targetVolume, fadeOutStart);
    bgmGain.gain.linearRampToValueAtTime(0, bgmEnd);

    bgmSource.connect(bgmGain);
    bgmGain.connect(offlineCtx.destination);

    bgmSource.start(bgmStart);
    bgmSource.stop(bgmEnd);
  }

  onProgress?.({ percent: 60, message: 'Đang kết xuất hòa âm...' });

  const renderedAudioBuffer = await offlineCtx.startRendering();
  const renderedFloats = renderedAudioBuffer.getChannelData(0);

  onProgress?.({ percent: 85, message: 'Đang nén MP3 CBR 48 kbps...' });

  const int16Samples = float32ToInt16(renderedFloats);

  try {
    const mp3Bytes = encodeClientPcm16ToMp3(int16Samples, sampleRate, 48);
    onProgress?.({ percent: 100, message: 'Hoàn tất!' });
    downloadMp3Bytes(mp3Bytes, `${title}-podcast-phoi-nhac`);
  } catch {
    onProgress?.({ percent: 95, message: 'Đang tạo tệp WAV...' });
    const wavBlob = encodePcm16ToWavBlob(int16Samples, sampleRate);
    const wavUrl = URL.createObjectURL(wavBlob);
    const anchor = document.createElement('a');
    anchor.href = wavUrl;
    anchor.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-podcast.wav`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(wavUrl), 1000);
  }
}
