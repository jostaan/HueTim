import { BASE_SPEED } from '../config/app.ts';
import { stripVietnameseAccents } from '../utils/vi.ts';
import { applyPitchPreservedSpeed } from './jingle.ts';

export interface PlayerSegmentItem {
  index: number;
  mp3Bytes: Uint8Array;
  durationMs: number;
}

export interface SegmentedPlayerSnapshot {
  isPlaying: boolean;
  isPlayingIntro: boolean;
  isWaitingForNextSegment: boolean;
  activeSegmentIndex: number;
  loadedSegmentsCount: number;
  totalSegmentsCount: number;
  currentTimeMs: number;
  totalDurationMs: number;
  playbackRate: number;
  error: string | null;
}

export function mergeMp3Segments(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function buildSafeMp3Filename(title: string): string {
  const ascii = stripVietnameseAccents(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const base = ascii || 'hue-tim-ban-doc';
  return `${base}.mp3`;
}

export function downloadMp3Bytes(mp3Bytes: Uint8Array, title: string): void {
  const copy = new Uint8Array(mp3Bytes.byteLength);
  copy.set(mp3Bytes);
  const blob = new Blob([copy.buffer], { type: 'audio/mpeg' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = buildSafeMp3Filename(title);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function computeCumulativeProgress(
  segmentDurationsMs: readonly number[],
  activeSegmentIndex: number,
  segmentCurrentMs: number
): { currentTimeMs: number; totalDurationMs: number } {
  let prefixMs = 0;
  let totalDurationMs = 0;
  for (let i = 0; i < segmentDurationsMs.length; i += 1) {
    const dur = Math.max(0, segmentDurationsMs[i] ?? 0);
    if (i < activeSegmentIndex) {
      prefixMs += dur;
    }
    totalDurationMs += dur;
  }
  const currentActiveDur = Math.max(
    0,
    segmentDurationsMs[activeSegmentIndex] ?? 0
  );
  const clampedOffset = Math.min(
    currentActiveDur || segmentCurrentMs,
    Math.max(0, segmentCurrentMs)
  );
  return {
    currentTimeMs: Math.round(prefixMs + clampedOffset),
    totalDurationMs: Math.round(totalDurationMs),
  };
}

export function locateSeekPosition(
  segmentDurationsMs: readonly number[],
  targetMs: number
): { segmentIndex: number; offsetMs: number } {
  if (segmentDurationsMs.length === 0) {
    return { segmentIndex: 0, offsetMs: 0 };
  }
  const clamped = Math.max(0, targetMs);
  let acc = 0;
  for (let i = 0; i < segmentDurationsMs.length; i += 1) {
    const dur = Math.max(0, segmentDurationsMs[i] ?? 0);
    if (clamped < acc + dur || i === segmentDurationsMs.length - 1) {
      return {
        segmentIndex: i,
        offsetMs: Math.max(0, Math.min(dur, clamped - acc)),
      };
    }
    acc += dur;
  }
  return { segmentIndex: 0, offsetMs: 0 };
}

export class SegmentedAudioPlayer {
  private readonly audio: HTMLAudioElement;
  private readonly segments = new Map<
    number,
    { bytes: Uint8Array; durationMs: number; url: string }
  >();
  private totalSegmentsCount = 0;
  private activeSegmentIndex = 0;
  private activeLoadedSrcIndex: number | null = null;
  private playbackRate = BASE_SPEED;
  private isPlaying = false;
  private isPlayingIntro = false;
  private introPlayedForCurrentTrack = false;
  private introTrack: { url: string; durationMs: number } | null = null;
  private isWaitingForNextSegment = false;
  private error: string | null = null;
  private title = 'Tòa soạn HUỆ TÍM';
  private pendingSeekOffsetSec: number | null = null;
  private readonly listeners = new Set<(snap: SegmentedPlayerSnapshot) => void>();

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    applyPitchPreservedSpeed(this.audio, this.playbackRate);

    this.audio.addEventListener('timeupdate', () => this.emit());
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.emit();
    });
    this.audio.addEventListener('pause', () => {
      if (!this.audio.ended) {
        this.isPlaying = false;
        this.emit();
      }
    });
    this.audio.addEventListener('ended', () => {
      void this.handleSegmentEnded();
    });
    this.audio.addEventListener('error', () => {
      this.isPlaying = false;
      this.isPlayingIntro = false;
      this.error = 'Trình duyệt không phát được đoạn âm thanh này.';
      this.emit();
    });
  }

  subscribe(listener: (snap: SegmentedPlayerSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): SegmentedPlayerSnapshot {
    const durations = this.getOrderedDurations();
    const segmentCurrentMs = this.isPlayingIntro
      ? 0
      : Number.isFinite(this.audio.currentTime)
        ? Math.round(this.audio.currentTime * 1000)
        : 0;
    const progress = computeCumulativeProgress(
      durations,
      this.activeSegmentIndex,
      segmentCurrentMs
    );
    return {
      isPlaying: this.isPlaying,
      isPlayingIntro: this.isPlayingIntro,
      isWaitingForNextSegment: this.isWaitingForNextSegment,
      activeSegmentIndex: this.activeSegmentIndex,
      loadedSegmentsCount: this.segments.size,
      totalSegmentsCount: Math.max(this.totalSegmentsCount, this.segments.size),
      currentTimeMs: progress.currentTimeMs,
      totalDurationMs: progress.totalDurationMs,
      playbackRate: this.playbackRate,
      error: this.error,
    };
  }

  private getOrderedDurations(): number[] {
    const count = Math.max(this.totalSegmentsCount, this.segments.size);
    const out: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const seg = this.segments.get(i);
      if (seg) {
        out.push(seg.durationMs);
      }
    }
    return out;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.updateMediaSessionPosition(snap);
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  setIntroTrack(track: { url: string; durationMs: number } | null): void {
    this.introTrack = track;
  }

  setTrackMeta(title: string, totalSegmentsCount: number): void {
    this.title = title.trim() || 'Tòa soạn HUỆ TÍM';
    this.totalSegmentsCount = totalSegmentsCount;
    this.registerMediaSession();
    this.emit();
  }

  reset(title = 'Tòa soạn HUỆ TÍM', totalSegmentsCount = 0): void {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    for (const seg of this.segments.values()) {
      URL.revokeObjectURL(seg.url);
    }
    this.segments.clear();
    this.activeSegmentIndex = 0;
    this.activeLoadedSrcIndex = null;
    this.pendingSeekOffsetSec = null;
    this.isPlaying = false;
    this.isPlayingIntro = false;
    this.introPlayedForCurrentTrack = false;
    this.isWaitingForNextSegment = false;
    this.error = null;
    this.title = title.trim() || 'Tòa soạn HUỆ TÍM';
    this.totalSegmentsCount = totalSegmentsCount;
    this.emit();
  }

  appendSegment(item: PlayerSegmentItem): void {
    const prev = this.segments.get(item.index);
    if (prev) {
      URL.revokeObjectURL(prev.url);
    }
    const copy = new Uint8Array(item.mp3Bytes.byteLength);
    copy.set(item.mp3Bytes);
    const blob = new Blob([copy.buffer], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    this.segments.set(item.index, {
      bytes: item.mp3Bytes,
      durationMs: item.durationMs,
      url,
    });

    if (
      this.isWaitingForNextSegment &&
      !this.isPlayingIntro &&
      item.index === this.activeSegmentIndex
    ) {
      this.isWaitingForNextSegment = false;
      void this.playSegmentAt(item.index, 0);
      return;
    }

    this.emit();
  }

  private async playIntroJingle(): Promise<void> {
    if (!this.introTrack) {
      await this.playSegmentAt(0, 0);
      return;
    }

    this.isPlayingIntro = true;
    this.introPlayedForCurrentTrack = true;
    this.activeSegmentIndex = 0;
    this.activeLoadedSrcIndex = -1;
    this.isWaitingForNextSegment = false;
    this.error = null;
    this.audio.src = this.introTrack.url;

    await new Promise<void>((resolve) => {
      const onReady = () => {
        this.audio.removeEventListener('loadedmetadata', onReady);
        resolve();
      };
      this.audio.addEventListener('loadedmetadata', onReady, { once: true });
      this.audio.load();
    });

    applyPitchPreservedSpeed(this.audio, 1.0);
    try {
      await this.audio.play();
      this.isPlaying = true;
      this.registerMediaSession();
    } catch {
      this.isPlaying = false;
      this.isPlayingIntro = false;
    }
    this.emit();
  }

  private async playSegmentAt(
    segmentIndex: number,
    offsetSec: number
  ): Promise<void> {
    const seg = this.segments.get(segmentIndex);
    if (!seg) {
      if (segmentIndex < this.totalSegmentsCount) {
        this.activeSegmentIndex = segmentIndex;
        this.isWaitingForNextSegment = true;
        this.emit();
      } else {
        this.isPlaying = false;
        this.isPlayingIntro = false;
        this.isWaitingForNextSegment = false;
        this.emit();
      }
      return;
    }

    this.isPlayingIntro = false;
    this.activeSegmentIndex = segmentIndex;
    this.isWaitingForNextSegment = false;
    this.error = null;

    if (this.activeLoadedSrcIndex !== segmentIndex) {
      this.audio.src = seg.url;
      this.activeLoadedSrcIndex = segmentIndex;
      this.pendingSeekOffsetSec = offsetSec > 0 ? offsetSec : null;
      await new Promise<void>((resolve) => {
        const onReady = () => {
          this.audio.removeEventListener('loadedmetadata', onReady);
          resolve();
        };
        this.audio.addEventListener('loadedmetadata', onReady, { once: true });
        this.audio.load();
      });
      if (this.pendingSeekOffsetSec !== null) {
        this.audio.currentTime = Math.min(
          this.audio.duration || this.pendingSeekOffsetSec,
          this.pendingSeekOffsetSec
        );
        this.pendingSeekOffsetSec = null;
      }
    } else if (offsetSec >= 0) {
      this.audio.currentTime = offsetSec;
    }

    applyPitchPreservedSpeed(this.audio, this.playbackRate);
    try {
      await this.audio.play();
      this.isPlaying = true;
      this.registerMediaSession();
    } catch {
      this.isPlaying = false;
    }
    this.emit();
  }

  private async handleSegmentEnded(): Promise<void> {
    if (this.isPlayingIntro) {
      this.isPlayingIntro = false;
      await this.playSegmentAt(0, 0);
      return;
    }

    const nextIdx = this.activeSegmentIndex + 1;
    const total = Math.max(this.totalSegmentsCount, this.segments.size);
    if (nextIdx >= total) {
      this.isPlaying = false;
      this.isWaitingForNextSegment = false;
      this.introPlayedForCurrentTrack = false;
      this.emit();
      return;
    }

    const nextSeg = this.segments.get(nextIdx);
    if (nextSeg) {
      await this.playSegmentAt(nextIdx, 0);
    } else {
      this.activeSegmentIndex = nextIdx;
      this.isWaitingForNextSegment = true;
      this.emit();
    }
  }

  async play(): Promise<void> {
    if (this.segments.size === 0) {
      return;
    }
    if (this.isPlayingIntro && this.activeLoadedSrcIndex === -1 && this.audio.src) {
      applyPitchPreservedSpeed(this.audio, 1.0);
      await this.audio.play();
      this.isPlaying = true;
      this.emit();
      return;
    }
    if (this.activeLoadedSrcIndex === this.activeSegmentIndex && this.audio.src) {
      if (this.audio.ended) {
        if (this.introTrack) {
          await this.playIntroJingle();
        } else {
          await this.playSegmentAt(0, 0);
        }
        return;
      }
      applyPitchPreservedSpeed(this.audio, this.playbackRate);
      await this.audio.play();
      this.isPlaying = true;
      this.emit();
      return;
    }
    if (
      this.introTrack &&
      !this.introPlayedForCurrentTrack &&
      this.activeSegmentIndex === 0
    ) {
      await this.playIntroJingle();
      return;
    }
    await this.playSegmentAt(this.activeSegmentIndex, 0);
  }

  pause(): void {
    this.audio.pause();
    this.isPlaying = false;
    this.isWaitingForNextSegment = false;
    this.emit();
  }

  async seekToMs(targetMs: number): Promise<void> {
    const durations = this.getOrderedDurations();
    const pos = locateSeekPosition(durations, targetMs);
    if (!this.segments.has(pos.segmentIndex)) {
      return;
    }
    const wasPlaying = this.isPlaying;
    this.isPlayingIntro = false;
    this.introPlayedForCurrentTrack = true;
    await this.playSegmentAt(pos.segmentIndex, pos.offsetMs / 1000);
    if (!wasPlaying) {
      this.pause();
    }
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = Math.min(2, Math.max(0.75, rate));
    if (!this.isPlayingIntro) {
      applyPitchPreservedSpeed(this.audio, this.playbackRate);
    }
    this.emit();
  }

  setVolume(volume: number): void {
    this.audio.volume = Math.max(0, Math.min(1, volume));
  }

  getVolume(): number {
    return this.audio.volume;
  }

  getMergedMp3Bytes(): Uint8Array | null {
    const total = Math.max(this.totalSegmentsCount, this.segments.size);
    if (total === 0 || this.segments.size < total) {
      return null;
    }
    const ordered: Uint8Array[] = [];
    for (let i = 0; i < total; i += 1) {
      const seg = this.segments.get(i);
      if (!seg) {
        return null;
      }
      ordered.push(seg.bytes);
    }
    return mergeMp3Segments(ordered);
  }

  private registerMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: this.title,
          artist: 'Tòa soạn HUỆ TÍM',
          album: 'Bản đọc Hướng đạo',
        });
      }
      navigator.mediaSession.setActionHandler('play', () => {
        void this.play();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        this.pause();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          void this.seekToMs(details.seekTime * 1000);
        }
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        if (this.activeSegmentIndex > 0) {
          void this.playSegmentAt(this.activeSegmentIndex - 1, 0);
        }
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        if (this.segments.has(this.activeSegmentIndex + 1)) {
          void this.playSegmentAt(this.activeSegmentIndex + 1, 0);
        }
      });
    } catch {
      // Ignore Media Session errors on unsupported platforms
    }
  }

  private updateMediaSessionPosition(snap: SegmentedPlayerSnapshot): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    if (snap.totalDurationMs <= 0) {
      return;
    }
    try {
      navigator.mediaSession.setPositionState({
        duration: snap.totalDurationMs / 1000,
        position: Math.min(snap.totalDurationMs, snap.currentTimeMs) / 1000,
        playbackRate: snap.playbackRate,
      });
    } catch {
      // Ignore invalid position state errors
    }
  }

  destroy(): void {
    this.reset();
    this.listeners.clear();
  }
}

export class BrowserSpeechFallback {
  private speaking = false;
  private voicesLoaded = false;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private readonly listeners = new Set<(speaking: boolean) => void>();

  constructor() {
    this.pickVietnameseVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        this.pickVietnameseVoice();
      });
    }
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  private pickVietnameseVoice(): void {
    if (!this.isSupported()) {
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      this.voicesLoaded = true;
    }
    const viVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('vi-vn')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ??
      null;
    this.selectedVoice = viVoice;
  }

  subscribe(listener: (speaking: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.speaking);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const l of this.listeners) {
      l(this.speaking);
    }
  }

  speak(text: string): { ok: boolean; message?: string } {
    if (!this.isSupported()) {
      return {
        ok: false,
        message: 'Trình duyệt này không hỗ trợ đọc văn bản trực tiếp.',
      };
    }

    if (!this.voicesLoaded) {
      this.pickVietnameseVoice();
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'vi-VN';
    if (this.selectedVoice) {
      utterance.voice = this.selectedVoice;
    }
    utterance.rate = 1.0;

    utterance.onstart = () => {
      this.speaking = true;
      this.emit();
    };
    utterance.onend = () => {
      this.speaking = false;
      this.emit();
    };
    utterance.onerror = () => {
      this.speaking = false;
      this.emit();
    };

    window.speechSynthesis.speak(utterance);
    this.speaking = true;
    this.emit();

    return {
      ok: true,
      message: this.selectedVoice
        ? undefined
        : 'Chưa thấy giọng tiếng Việt cài sẵn; trình duyệt sẽ dùng giọng mặc định.',
    };
  }

  stop(): void {
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
    this.speaking = false;
    this.emit();
  }
}
