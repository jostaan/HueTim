import { useEffect, useState } from 'react';
import { BASE_SPEED } from '../config/app.ts';
import {
  findNextPlayableIndex,
  type PlaylistTrackCandidate,
} from '../utils/libraryFilter.ts';
import { getCachedAudio } from './audioIdbCache.ts';
import { AudioStore } from './audioStore.ts';
import {
  SegmentedAudioPlayer,
  type SegmentedPlayerSnapshot,
} from './segmentedPlayer.ts';
import type { ContentDoc } from './store.ts';

export interface GlobalPlayerState {
  activeDoc: ContentDoc | null;
  queue: PlaylistTrackCandidate[];
  currentIndex: number;
  isOpenFullSheet: boolean;
  isMinimized: boolean;
  loadingTrack: boolean;
  error: string | null;
  snapshot: SegmentedPlayerSnapshot;
}

const INITIAL_SNAPSHOT: SegmentedPlayerSnapshot = {
  isPlaying: false,
  isPlayingIntro: false,
  isWaitingForNextSegment: false,
  activeSegmentIndex: 0,
  loadedSegmentsCount: 0,
  totalSegmentsCount: 0,
  currentTimeMs: 0,
  totalDurationMs: 0,
  playbackRate: BASE_SPEED,
  error: null,
};

let state: GlobalPlayerState = {
  activeDoc: null,
  queue: [],
  currentIndex: -1,
  isOpenFullSheet: false,
  isMinimized: false,
  loadingTrack: false,
  error: null,
  snapshot: INITIAL_SNAPSHOT,
};

const listeners = new Set<(next: GlobalPlayerState) => void>();
let sharedPlayer: SegmentedAudioPlayer | null = null;
let activeUid = '';
let loadToken = 0;
let externalStopCallback: (() => void) | null = null;
let lastTrackEndCheckWasPlaying = false;

function emit(): void {
  const copy = { ...state };
  for (const listener of listeners) {
    listener(copy);
  }
}

function setState(patch: Partial<GlobalPlayerState>): void {
  state = { ...state, ...patch };
  emit();
}

function ensurePlayer(): SegmentedAudioPlayer {
  if (!sharedPlayer) {
    sharedPlayer = new SegmentedAudioPlayer();
    sharedPlayer.subscribe((snap) => {
      const prev = state.snapshot;
      setState({ snapshot: snap });

      // Detect natural track completion for playlist auto-advance
      const finishedAllSegments =
        prev.isPlaying &&
        !snap.isPlaying &&
        !snap.isPlayingIntro &&
        !snap.isWaitingForNextSegment &&
        snap.loadedSegmentsCount > 0 &&
        snap.totalDurationMs > 0 &&
        snap.activeSegmentIndex >= snap.totalSegmentsCount - 1 &&
        snap.currentTimeMs >= snap.totalDurationMs - 350;

      if (finishedAllSegments && !lastTrackEndCheckWasPlaying) {
        lastTrackEndCheckWasPlaying = true;
        void advancePlaylistOnTrackEnd();
      } else if (snap.isPlaying) {
        lastTrackEndCheckWasPlaying = false;
      }
    });
  }
  return sharedPlayer;
}

function installPlaylistMediaSessionHandlers(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return;
  }
  try {
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      void playPreviousInQueue();
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      void playNextInQueue();
    });
    navigator.mediaSession.setActionHandler('seekbackward', (details) => {
      const offsetMs = ((details.seekOffset ?? 15) * 1000);
      void seekByDeltaMs(-offsetMs);
    });
    navigator.mediaSession.setActionHandler('seekforward', (details) => {
      const offsetMs = ((details.seekOffset ?? 15) * 1000);
      void seekByDeltaMs(offsetMs);
    });
  } catch {
    // Ignore unsupported Media Session handlers
  }
}

async function advancePlaylistOnTrackEnd(): Promise<void> {
  if (state.queue.length === 0 || state.currentIndex < 0) {
    return;
  }
  const nextIdx = findNextPlayableIndex(state.queue, state.currentIndex, 1);
  if (nextIdx === null) {
    // Reached end of playlist -> stop cleanly
    return;
  }
  await playQueueIndex(nextIdx);
}

export function stopGlobalPlayerForExternalOwner(stopExternal: () => void): void {
  if (externalStopCallback && externalStopCallback !== stopExternal) {
    try {
      externalStopCallback();
    } catch {
      // Ignore
    }
  }
  externalStopCallback = stopExternal;

  // Stop & free global mini-player stream so only one stream plays
  loadToken += 1;
  if (sharedPlayer) {
    sharedPlayer.reset();
  }
  if (state.activeDoc) {
    setState({
      activeDoc: null,
      queue: [],
      currentIndex: -1,
      isOpenFullSheet: false,
      isMinimized: false,
      loadingTrack: false,
      error: null,
    });
  }
}

export function releaseExternalOwner(stopExternal: () => void): void {
  if (externalStopCallback === stopExternal) {
    externalStopCallback = null;
  }
}

function stopExternalOwner(): void {
  if (externalStopCallback) {
    const fn = externalStopCallback;
    externalStopCallback = null;
    try {
      fn();
    } catch {
      // Ignore
    }
  }
}

async function loadAndPlayDoc(doc: ContentDoc, uid: string): Promise<void> {
  const audioId = doc.podcast?.audioId;
  if (!audioId) {
    setState({
      loadingTrack: false,
      error: 'Mục này chưa có âm thanh để phát.',
    });
    return;
  }

  const player = ensurePlayer();
  const myToken = ++loadToken;
  lastTrackEndCheckWasPlaying = false;
  player.reset(doc.title || 'Podcast HUỆ TÍM', 1);
  setState({
    activeDoc: doc,
    loadingTrack: true,
    error: null,
  });

  try {
    const cached = await getCachedAudio(audioId);
    if (myToken !== loadToken) return;

    if (cached && cached.mp3Bytes.byteLength > 0) {
      player.setTrackMeta(doc.title || 'Podcast HUỆ TÍM', 1);
      player.appendSegment({
        index: 0,
        mp3Bytes: cached.mp3Bytes,
        durationMs: cached.totalDurationMs,
      });
      setState({ loadingTrack: false });
      await player.play();
      installPlaylistMediaSessionHandlers();
      return;
    }

    const meta = await AudioStore.getMeta(uid, audioId);
    if (myToken !== loadToken) return;

    if (!meta || meta.status !== 'complete' || meta.segments.length === 0) {
      setState({
        loadingTrack: false,
        error: 'Bản âm thanh chưa hoàn tất trên đám mây.',
      });
      return;
    }

    player.setTrackMeta(doc.title || 'Podcast HUỆ TÍM', meta.segments.length);
    for (const seg of meta.segments) {
      if (myToken !== loadToken) return;
      const bytes = await AudioStore.getSegment(uid, audioId, seg.index, seg.partCount);
      if (myToken !== loadToken) return;
      player.appendSegment({
        index: seg.index,
        mp3Bytes: bytes,
        durationMs: seg.durationMs,
      });
      if (seg.index === 0) {
        setState({ loadingTrack: false });
        await player.play();
        installPlaylistMediaSessionHandlers();
      }
    }
  } catch (err) {
    if (myToken !== loadToken) return;
    setState({
      loadingTrack: false,
      error:
        err instanceof Error
          ? err.message
          : 'Không tải được âm thanh để phát.',
    });
  }
}

export async function playQueueIndex(index: number): Promise<void> {
  const candidate = state.queue[index];
  if (!candidate || !candidate.hasCompleteAudio || !activeUid) {
    return;
  }
  setState({
    currentIndex: index,
    isMinimized: false,
  });
  await loadAndPlayDoc(candidate.doc, activeUid);
}

export async function startPlaylistPlayback(options: {
  uid: string;
  candidates: readonly PlaylistTrackCandidate[];
  startDocId?: string;
}): Promise<{ ok: boolean; message?: string }> {
  stopExternalOwner();
  activeUid = options.uid;
  const list = [...options.candidates];

  let startIdx = -1;
  if (options.startDocId) {
    const requested = list.findIndex((c) => c.doc.id === options.startDocId);
    if (requested >= 0 && list[requested].hasCompleteAudio) {
      startIdx = requested;
    } else if (requested >= 0) {
      startIdx = findNextPlayableIndex(list, requested, 1) ?? -1;
    }
  }
  if (startIdx < 0) {
    startIdx = list.findIndex((c) => c.hasCompleteAudio);
  }

  if (startIdx < 0) {
    return {
      ok: false,
      message: 'Chưa có bài nào có âm thanh hoàn chỉnh trong danh sách hiện tại.',
    };
  }

  setState({
    queue: list,
    currentIndex: startIdx,
    isMinimized: false,
    error: null,
  });

  await playQueueIndex(startIdx);
  return { ok: true };
}

export async function playSingleLibraryDoc(
  uid: string,
  doc: ContentDoc,
  playlistContext?: readonly PlaylistTrackCandidate[]
): Promise<void> {
  stopExternalOwner();
  activeUid = uid;
  if (playlistContext && playlistContext.length > 0) {
    const idx = playlistContext.findIndex((c) => c.doc.id === doc.id);
    setState({
      queue: [...playlistContext],
      currentIndex: idx >= 0 ? idx : 0,
      isMinimized: false,
    });
  } else {
    setState({
      queue: [{ doc, hasCompleteAudio: true }],
      currentIndex: 0,
      isMinimized: false,
    });
  }
  await loadAndPlayDoc(doc, uid);
}

export function toggleGlobalPlayPause(): void {
  const player = ensurePlayer();
  if (state.snapshot.isPlaying) {
    player.pause();
  } else if (state.snapshot.loadedSegmentsCount > 0) {
    void player.play();
    installPlaylistMediaSessionHandlers();
  } else if (state.activeDoc && activeUid) {
    void loadAndPlayDoc(state.activeDoc, activeUid);
  }
}

export async function seekGlobalToMs(targetMs: number): Promise<void> {
  const player = ensurePlayer();
  await player.seekToMs(targetMs);
}

export async function seekByDeltaMs(deltaMs: number): Promise<void> {
  const snap = state.snapshot;
  const target = Math.max(
    0,
    Math.min(snap.totalDurationMs, snap.currentTimeMs + deltaMs)
  );
  await seekGlobalToMs(target);
}

export function setGlobalPlaybackRate(rate: number): void {
  ensurePlayer().setPlaybackRate(rate);
}

export async function playNextInQueue(): Promise<void> {
  const nextIdx = findNextPlayableIndex(state.queue, state.currentIndex, 1);
  if (nextIdx !== null) {
    await playQueueIndex(nextIdx);
  }
}

export async function playPreviousInQueue(): Promise<void> {
  const prevIdx = findNextPlayableIndex(state.queue, state.currentIndex, -1);
  if (prevIdx !== null) {
    await playQueueIndex(prevIdx);
  }
}

export function setGlobalPlayerMinimized(minimized: boolean): void {
  setState({
    isMinimized: minimized,
    isOpenFullSheet: minimized ? false : state.isOpenFullSheet,
  });
}

export function setGlobalFullSheetOpen(open: boolean): void {
  setState({
    isOpenFullSheet: open,
    isMinimized: open ? false : state.isMinimized,
  });
}

export function closeAndFreeGlobalPlayer(): void {
  loadToken += 1;
  lastTrackEndCheckWasPlaying = false;
  if (sharedPlayer) {
    sharedPlayer.reset();
  }
  setState({
    activeDoc: null,
    queue: [],
    currentIndex: -1,
    isOpenFullSheet: false,
    isMinimized: false,
    loadingTrack: false,
    error: null,
  });
}

export function useGlobalPlayerState(): GlobalPlayerState {
  const [snap, setSnap] = useState<GlobalPlayerState>(state);
  useEffect(() => {
    const listener = (next: GlobalPlayerState) => setSnap(next);
    listeners.add(listener);
    setSnap(state);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return snap;
}
