import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  HardDrive,
  Headphones,
  Loader2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume1,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { PronunciationEntry } from '../../shared/pronunciation.ts';
import type { CastOverrideSetting } from '../../shared/scriptDialogue.ts';
import { BASE_SPEED } from '../config/app.ts';
import {
  BGM_TRACKS,
  INTRO_TRACKS,
  getIntroTrack,
  getBgmTrack,
  playLibraryPreview,
  stopLibraryPreview,
  type BgmTrackItem,
  type IntroTrackItem,
} from '../services/podcastAudioLibrary.ts';
import {
  DEFAULT_MIX_SETTINGS,
  getIntroTrackAudioConfig,
  PodcastBgmController,
  renderAndExportPodcastMix,
  type PodcastMixSettings,
} from '../services/podcastMixer.ts';
import {
  fetchTtsVoices,
  planTtsAudio,
  recommendPodcastVoices,
  type RecommendVoiceApiResult,
  type TtsPlanResponse,
  type TtsVoiceItem,
  type TtsVoiceMode,
} from '../services/api.ts';
import {
  deleteCachedAudio,
  getCachedAudio,
} from '../services/audioIdbCache.ts';
import { runAudioJob, type AudioJobProgress } from '../services/audioJob.ts';
import { AudioStore, type StoredAudioMeta } from '../services/audioStore.ts';
import {
  estimatePodcastDurationSec,
  formatEstimatedDurationVi,
} from '../services/workflowClient.ts';
import {
  BrowserSpeechFallback,
  downloadMp3Bytes,
  mergeMp3Segments,
  SegmentedAudioPlayer,
  type SegmentedPlayerSnapshot,
} from '../services/segmentedPlayer.ts';
import {
  releaseExternalOwner,
  stopGlobalPlayerForExternalOwner,
} from '../services/globalPlayer.ts';
import {
  getPronunciationDict,
  getVoiceMappings,
  type ContentPodcastMeta,
} from '../services/store.ts';
import {
  readLocalCastOverrides,
  saveLocalCastOverrides,
} from '../services/localDraft.ts';
import { Button } from './ui/Button.tsx';
import { Card } from './ui/Card.tsx';
import { KeySlotChip } from './ui/Chip.tsx';
import { useToast } from './ui/Toast.tsx';
import { VoicePicker } from './VoicePicker.tsx';

export interface AudioPlayerCardProps {
  uid: string;
  contentId: string;
  title: string;
  text: string;
  genreId: string;
  styleId?: string;
  mode: 'article' | 'podcast';
  savedPodcast?: ContentPodcastMeta | null;
  audioTextAt?: string;
  castOverrides?: Record<string, CastOverrideSetting>;
  online: boolean;
  onPodcastUpdated?: (next: ContentPodcastMeta | null) => void;
  onApplyCastRecommendations?: (
    nextOverrides: Record<string, CastOverrideSetting>
  ) => void;
  autoStartNonce?: number;
}

function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AudioPlayerCard({
  uid,
  contentId,
  title,
  text,
  genreId,
  styleId,
  mode,
  savedPodcast,
  audioTextAt,
  castOverrides,
  online,
  onPodcastUpdated,
  onApplyCastRecommendations,
  autoStartNonce = 0,
}: AudioPlayerCardProps) {
  const { showToast } = useToast();

  const [voices, setVoices] = useState<TtsVoiceItem[]>([]);
  const [prebuiltVoices, setPrebuiltVoices] = useState<string[]>([
    'Kore',
    'Puck',
    'Charon',
    'Fenrir',
    'Zephyr',
  ]);
  const [voicePresetId, setVoicePresetId] = useState(
    savedPodcast?.voicePresetId || 'van-son'
  );
  const [voiceMode, setVoiceMode] = useState<TtsVoiceMode>('default');
  const [voiceOverrides, setVoiceOverrides] = useState<Record<string, string>>({});
  const [pronunciation, setPronunciation] = useState<PronunciationEntry[]>([]);
  const [localCastPatch, setLocalCastPatch] = useState<Record<
    string,
    CastOverrideSetting
  > | null>(null);

  const effectiveCastOverrides = useMemo(
    () => castOverrides ?? localCastPatch ?? readLocalCastOverrides(contentId),
    [castOverrides, localCastPatch, contentId]
  );
  const castOverridesKey = useMemo(
    () => JSON.stringify(effectiveCastOverrides),
    [effectiveCastOverrides]
  );

  const [plan, setPlan] = useState<TtsPlanResponse | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [storedMeta, setStoredMeta] = useState<StoredAudioMeta | null>(null);
  const [hasIdbCache, setHasIdbCache] = useState(false);

  const [oldAudioMeta, setOldAudioMeta] = useState<StoredAudioMeta | null>(null);
  const [oldAudioHasIdb, setOldAudioHasIdb] = useState(false);
  const [playingOldVersion, setPlayingOldVersion] = useState(false);

  const [recommendingVoice, setRecommendingVoice] = useState(false);
  const [voiceRecommendation, setVoiceRecommendation] = useState<Extract<
    RecommendVoiceApiResult,
    { ok: true }
  > | null>(null);

  const [showSpokenPreview, setShowSpokenPreview] = useState(false);
  const [jobRunning, setJobRunning] = useState(false);
  const [progress, setProgress] = useState<AudioJobProgress | null>(null);
  const [errorState, setErrorState] = useState<{
    message: string;
    canSwitchNextModel: boolean;
    failedLockedModel: string | null;
    canFallbackBrowserSpeech: boolean;
  } | null>(null);
  const [cloudFullNotice, setCloudFullNotice] = useState<string | null>(null);
  const [excludedModels, setExcludedModels] = useState<string[]>([]);
  const [mergedBytes, setMergedBytes] = useState<Uint8Array | null>(null);
  const [browserSpeechActive, setBrowserSpeechActive] = useState(false);
  const [browserSpeaking, setBrowserSpeaking] = useState(false);

  const playerRef = useRef<SegmentedAudioPlayer | null>(null);
  const speechRef = useRef<BrowserSpeechFallback | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recommendAbortRef = useRef<AbortController | null>(null);
  const handledAutoStartNonceRef = useRef<number>(0);

  const [playerSnap, setPlayerSnap] = useState<SegmentedPlayerSnapshot>({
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
  });

  // Single HTMLAudioElement player + browser speech fallback
  const stopAllLocalAudio = () => {
    abortRef.current?.abort();
    playerRef.current?.pause();
    speechRef.current?.stop();
    bgmRef.current?.stop(0.1);
    stopLibraryPreview();
    setPreviewingTrackId(null);
  };
  const stopAllLocalAudioRef = useRef(stopAllLocalAudio);
  stopAllLocalAudioRef.current = stopAllLocalAudio;
  const externalStopFnRef = useRef<() => void>(() => {
    stopAllLocalAudioRef.current();
  });

  useEffect(() => {
    const player = new SegmentedAudioPlayer();
    const speech = new BrowserSpeechFallback();
    playerRef.current = player;
    speechRef.current = speech;

    const unsubPlayer = player.subscribe(setPlayerSnap);
    const unsubSpeech = speech.subscribe(setBrowserSpeaking);
    const stopFn = externalStopFnRef.current;

    return () => {
      releaseExternalOwner(stopFn);
      abortRef.current?.abort();
      recommendAbortRef.current?.abort();
      unsubPlayer();
      unsubSpeech();
      player.destroy();
      speech.stop();
      playerRef.current = null;
      speechRef.current = null;
    };
  }, []);

  // Podcast intro and background music mixing settings
  const [mixSettings, setMixSettings] = useState<PodcastMixSettings>(DEFAULT_MIX_SETTINGS);
  const [showMixPanel, setShowMixPanel] = useState(true);
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const [exportingMix, setExportingMix] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ percent: number; message: string } | null>(null);

  const bgmRef = useRef<PodcastBgmController | null>(null);

  // Initialize and clean up BGM controller
  useEffect(() => {
    const bgm = new PodcastBgmController(mixSettings.bgmId, mixSettings.bgmVolume);
    bgmRef.current = bgm;
    return () => {
      stopLibraryPreview();
      bgm.destroy();
      bgmRef.current = null;
    };
  }, []);

  // Sync intro track URL whenever intro selection changes
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    if (mixSettings.introId === 'none') {
      player.setIntroTrack(null);
      return;
    }

    player.setIntroTrack(getIntroTrackAudioConfig(mixSettings.introId));
  }, [mixSettings.introId]);

  // Sync BGM track selection
  useEffect(() => {
    bgmRef.current?.setBgmId(mixSettings.bgmId);
  }, [mixSettings.bgmId]);

  // Sync BGM volume in real time
  useEffect(() => {
    bgmRef.current?.setVolume(mixSettings.bgmVolume);
  }, [mixSettings.bgmVolume]);

  // Sync Speech voice volume in real time
  useEffect(() => {
    playerRef.current?.setVolume(mixSettings.voiceVolume);
  }, [mixSettings.voiceVolume]);

  // Coordinate live BGM playback with speech player status
  useEffect(() => {
    const bgm = bgmRef.current;
    if (!bgm) return;

    if (playerSnap.isPlaying) {
      if (playerSnap.isPlayingIntro) {
        // Intro jingle is currently playing: keep BGM silent
        bgm.stop(0.1);
      } else {
        // Speech is playing: start or resume BGM loop with fade-in
        bgm.resume(1.2);
      }
    } else {
      // Speech paused or stopped
      bgm.pause(0.1);
    }
  }, [playerSnap.isPlaying, playerSnap.isPlayingIntro]);

  // Reset player state when contentId switches
  useEffect(() => {
    abortRef.current?.abort();
    recommendAbortRef.current?.abort();
    setRecommendingVoice(false);
    setVoiceRecommendation(null);
    setLocalCastPatch(null);
    setJobRunning(false);
    setProgress(null);
    setErrorState(null);
    setCloudFullNotice(null);
    setExcludedModels([]);
    setMergedBytes(null);
    setPlayingOldVersion(false);
    setBrowserSpeechActive(false);
    setVoiceMode('default');
    speechRef.current?.stop();
    playerRef.current?.reset(title || 'Tòa soạn HUỆ TÍM', 0);
    if (savedPodcast?.voicePresetId) {
      setVoicePresetId(savedPodcast.voicePresetId);
    }
  }, [contentId, title, savedPodcast?.voicePresetId]);

  // Load voices, user voice mappings, and pronunciation dictionary
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchTtsVoices(),
      getVoiceMappings(uid).catch(() => ({})),
      getPronunciationDict(uid).catch(() => []),
    ])
      .then(([voicesRes, overrides, dict]) => {
        if (!active) return;
        setVoices(voicesRes.voices);
        setPrebuiltVoices(voicesRes.prebuiltVoices);
        setVoiceOverrides(overrides);
        setPronunciation(dict);
        setVoicePresetId((prev) => {
          if (savedPodcast?.voicePresetId) {
            return savedPodcast.voicePresetId;
          }
          const exists = voicesRes.voices.some((v) => v.id === prev);
          return exists ? prev : voicesRes.defaultVoicePresetId;
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [uid, savedPodcast?.voicePresetId]);

  // Plan deterministic TTS segments & check both target audioId and any older linked savedPodcast.audioId
  useEffect(() => {
    const trimmed = text.trim();
    if (!trimmed || !online) {
      setPlan(null);
      setPlanError(null);
      setStoredMeta(null);
      setHasIdbCache(false);
      setOldAudioMeta(null);
      setOldAudioHasIdb(false);
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      planTtsAudio({
        contentId,
        voicePresetId,
        voiceMode,
        genreId,
        voiceOverrides,
        castOverrides: effectiveCastOverrides,
        text,
        pronunciation,
      })
        .then(async (nextPlan) => {
          if (!active) return;
          setPlan(nextPlan);
          setPlanError(null);

          const [cached, meta] = await Promise.all([
            getCachedAudio(nextPlan.audioId),
            AudioStore.getMeta(uid, nextPlan.audioId).catch(() => null),
          ]);
          if (!active) return;
          setHasIdbCache(Boolean(cached && cached.mp3Bytes.byteLength > 0));
          setStoredMeta(meta);

          const oldId = savedPodcast?.audioId;
          if (oldId && oldId !== nextPlan.audioId) {
            const [oldCached, oldMeta] = await Promise.all([
              getCachedAudio(oldId),
              AudioStore.getMeta(uid, oldId).catch(() => null),
            ]);
            if (!active) return;
            setOldAudioHasIdb(
              Boolean(oldCached && oldCached.mp3Bytes.byteLength > 0)
            );
            setOldAudioMeta(oldMeta);
          } else {
            setOldAudioHasIdb(false);
            setOldAudioMeta(null);
          }
        })
        .catch((err) => {
          if (!active) return;
          setPlan(null);
          setPlanError(
            err instanceof Error
              ? err.message
              : 'Không tính được số đoạn đọc.'
          );
        });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    uid,
    contentId,
    voicePresetId,
    voiceMode,
    genreId,
    voiceOverrides,
    castOverridesKey,
    text,
    pronunciation,
    savedPodcast?.audioId,
    online,
  ]);

  const startSynthesisAndPlay = async (options: {
    nextExcluded?: string[];
    replaceOldAudioId?: string | null;
  } = {}) => {
    if (abortRef.current || jobRunning) return;
    const player = playerRef.current;
    if (!player) return;

    const nextExcluded = options.nextExcluded ?? excludedModels;
    const replaceOldId =
      options.replaceOldAudioId !== undefined
        ? options.replaceOldAudioId
        : savedPodcast?.audioId && savedPodcast.audioId !== plan?.audioId
          ? savedPodcast.audioId
          : null;

    stopGlobalPlayerForExternalOwner(externalStopFnRef.current);
    speechRef.current?.stop();
    setBrowserSpeechActive(false);
    setPlayingOldVersion(false);
    setErrorState(null);
    setCloudFullNotice(null);
    setMergedBytes(null);
    player.reset(title || 'Podcast HUỆ TÍM', plan?.segments ?? 1);

    const controller = new AbortController();
    abortRef.current = controller;
    setJobRunning(true);

    let firstStarted = false;

    const result = await runAudioJob({
      uid,
      contentId,
      title: title || 'Podcast HUỆ TÍM',
      text,
      voicePresetId,
      voiceMode,
      genreId,
      voiceOverrides,
      castOverrides: effectiveCastOverrides,
      pronunciation,
      replaceOldAudioId: replaceOldId,
      audioTextAt,
      excludeModels: nextExcluded,
      signal: controller.signal,
      onProgress: (p) => {
        setProgress(p);
        if (p.cloudFullNotice) {
          setCloudFullNotice(p.cloudFullNotice);
        }
      },
      onSegmentReady: (seg, totalSegments) => {
        player.setTrackMeta(title || 'Podcast HUỆ TÍM', totalSegments);
        player.appendSegment(seg);
      },
      onFirstSegmentReadyToPlay: () => {
        if (!firstStarted) {
          firstStarted = true;
          void player.play();
        }
      },
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setJobRunning(false);

    if (result.ok) {
      setMergedBytes(result.mergedBytes);
      if (result.cloudFullNotice) {
        setCloudFullNotice(result.cloudFullNotice);
      }
      if (result.usedSystemFallback) {
        showToast(
          'Key cá nhân không khả dụng với TTS, đang dùng key hệ thống.',
          'info'
        );
      }
      setHasIdbCache(true);
      const updatedMeta = await AudioStore.getMeta(uid, result.audioId).catch(
        () => null
      );
      setStoredMeta(updatedMeta);
      if (replaceOldId && replaceOldId !== result.audioId) {
        setOldAudioMeta(null);
        setOldAudioHasIdb(false);
      }
      onPodcastUpdated?.({
        voicePresetId,
        audioId: result.audioId,
        audioTextAt: audioTextAt ?? new Date().toISOString(),
        lastVoicedAt: new Date().toISOString(),
      });
    } else if (result.code !== 'CANCELLED') {
      setErrorState({
        message: result.error,
        canSwitchNextModel: result.canSwitchNextModel,
        failedLockedModel: result.failedLockedModel ?? null,
        canFallbackBrowserSpeech: result.canFallbackBrowserSpeech,
      });
    }
  };

  // Play an older saved version directly from IndexedDB / Firestore (0 TTS calls)
  const handlePlayOldSavedVersion = async () => {
    const oldId = savedPodcast?.audioId;
    const player = playerRef.current;
    if (!oldId || !player) return;

    stopGlobalPlayerForExternalOwner(externalStopFnRef.current);
    speechRef.current?.stop();
    setBrowserSpeechActive(false);
    setErrorState(null);
    setPlayingOldVersion(true);

    try {
      const cached = await getCachedAudio(oldId);
      if (cached && cached.mp3Bytes.byteLength > 0) {
        player.reset(title || 'Podcast HUỆ TÍM', 1);
        player.appendSegment({
          index: 0,
          mp3Bytes: cached.mp3Bytes,
          durationMs: cached.totalDurationMs,
        });
        setMergedBytes(cached.mp3Bytes);
        await player.play();
        return;
      }

      const meta =
        oldAudioMeta ?? (await AudioStore.getMeta(uid, oldId).catch(() => null));
      if (!meta || meta.segments.length === 0) {
        showToast('Không tìm thấy dữ liệu bản âm thanh cũ.', 'warning');
        setPlayingOldVersion(false);
        return;
      }

      player.reset(title || 'Podcast HUỆ TÍM', meta.segments.length);
      const chunks: Uint8Array[] = [];
      for (const seg of meta.segments) {
        const bytes = await AudioStore.getSegment(
          uid,
          oldId,
          seg.index,
          seg.partCount
        );
        chunks.push(bytes);
        player.appendSegment({
          index: seg.index,
          mp3Bytes: bytes,
          durationMs: seg.durationMs,
        });
        if (seg.index === 0) {
          void player.play();
        }
      }
      setMergedBytes(mergeMp3Segments(chunks));
    } catch (err) {
      setPlayingOldVersion(false);
      showToast(
        err instanceof Error ? err.message : 'Không nạp được bản âm thanh cũ.',
        'error'
      );
    }
  };

  const handleSwitchNextModel = async () => {
    const failed = errorState?.failedLockedModel;
    const nextExcluded = failed
      ? Array.from(new Set([...excludedModels, failed]))
      : excludedModels;
    setExcludedModels(nextExcluded);

    if (plan?.audioId) {
      await AudioStore.deleteAudio(uid, plan.audioId).catch(() => {});
      await deleteCachedAudio(plan.audioId).catch(() => {});
      setStoredMeta(null);
      setHasIdbCache(false);
    }
    await startSynthesisAndPlay({ nextExcluded });
  };

  const handleBrowserSpeech = () => {
    const speech = speechRef.current;
    if (!speech) return;
    stopGlobalPlayerForExternalOwner(externalStopFnRef.current);
    playerRef.current?.pause();
    setBrowserSpeechActive(true);
    const res = speech.speak(plan?.spokenPreview || text);
    if (!res.ok && res.message) {
      showToast(res.message, 'error');
    } else if (res.message) {
      showToast(res.message, 'info');
    }
  };

  const handleDeleteAudio = async () => {
    const targetId = playingOldVersion
      ? savedPodcast?.audioId
      : plan?.audioId ?? savedPodcast?.audioId;
    if (!targetId) return;
    abortRef.current?.abort();
    playerRef.current?.reset(title || 'Tòa soạn HUỆ TÍM', 0);
    setMergedBytes(null);
    setProgress(null);
    setErrorState(null);
    setPlayingOldVersion(false);
    await Promise.all([
      AudioStore.deleteAudio(uid, targetId).catch(() => {}),
      deleteCachedAudio(targetId).catch(() => {}),
    ]);
    if (targetId === plan?.audioId) {
      setStoredMeta(null);
      setHasIdbCache(false);
    }
    if (targetId === savedPodcast?.audioId) {
      setOldAudioMeta(null);
      setOldAudioHasIdb(false);
      onPodcastUpdated?.(null);
    }
    showToast('Đã xóa âm thanh đã lưu của bản này.', 'info');
  };

  const handleTogglePlayPause = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playerSnap.loadedSegmentsCount === 0) {
      void startSynthesisAndPlay();
      return;
    }
    if (playerSnap.isPlaying) {
      player.pause();
    } else {
      stopGlobalPlayerForExternalOwner(externalStopFnRef.current);
      void player.play();
    }
  };

  const handlePreviewTrack = (track: IntroTrackItem | BgmTrackItem) => {
    if (track.id === 'none') {
      stopLibraryPreview();
      setPreviewingTrackId(null);
      return;
    }

    if (previewingTrackId === track.id) {
      stopLibraryPreview();
      setPreviewingTrackId(null);
      return;
    }

    stopGlobalPlayerForExternalOwner(externalStopFnRef.current);
    if (playerSnap.isPlaying) {
      playerRef.current?.pause();
    }
    bgmRef.current?.stop(0.1);

    setPreviewingTrackId(track.id);
    playLibraryPreview(
      track,
      0.45,
      () => {
        setPreviewingTrackId((cur) => (cur === track.id ? null : cur));
      },
      (err) => {
        showToast(err.message, 'error');
      }
    );
  };

  const handleExportPodcastWithMusic = async () => {
    if (!downloadableBytes) return;
    setExportingMix(true);
    setExportProgress({ percent: 5, message: 'Đang khởi động bộ hòa âm...' });
    try {
      await renderAndExportPodcastMix({
        speechMp3Bytes: downloadableBytes,
        introId: mixSettings.introId,
        bgmId: mixSettings.bgmId,
        voiceVolume: mixSettings.voiceVolume,
        bgmVolume: mixSettings.bgmVolume,
        title: title || 'Podcast HUỆ TÍM',
        onProgress: setExportProgress,
      });
      showToast('Đã hòa âm và tải xuống Podcast có nhạc thành công!', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Lỗi khi hòa âm âm thanh.',
        'error'
      );
    } finally {
      setExportingMix(false);
      setExportProgress(null);
    }
  };

  const handleRequestVoiceRecommendation = async () => {
    if (!online || !text.trim() || recommendingVoice) {
      return;
    }
    recommendAbortRef.current?.abort();
    const controller = new AbortController();
    recommendAbortRef.current = controller;
    setRecommendingVoice(true);

    try {
      const res = await recommendPodcastVoices(
        {
          title: title || undefined,
          genreId,
          styleId,
          text,
        },
        controller.signal
      );

      if (controller.signal.aborted) {
        return;
      }

      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }

      setVoiceRecommendation(res);
      if (res.usedSystemFallback) {
        showToast(
          'Key cá nhân đang hết hạn mức, đã dùng key hệ thống để gợi ý giọng.',
          'info'
        );
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        showToast(
          err instanceof Error
            ? err.message
            : 'Không lấy được gợi ý giọng đọc từ AI.',
          'error'
        );
      }
    } finally {
      if (recommendAbortRef.current === controller) {
        recommendAbortRef.current = null;
      }
      setRecommendingVoice(false);
    }
  };

  const handleApplyVoiceRecommendation = () => {
    if (!voiceRecommendation) return;
    setPlayingOldVersion(false);
    setVoicePresetId(voiceRecommendation.recommendedVoiceId);
    const targetVoice = voices.find(
      (v) => v.id === voiceRecommendation.recommendedVoiceId
    );
    const appliedMode: TtsVoiceMode =
      voiceRecommendation.recommendedVoiceMode === 'alternate' &&
      targetVoice?.alternateDeliveryStyle
        ? 'alternate'
        : 'default';
    setVoiceMode(appliedMode);

    if (voiceRecommendation.castRecommendations.length > 0) {
      const nextOverrides: Record<string, CastOverrideSetting> = {
        ...effectiveCastOverrides,
      };
      for (const rec of voiceRecommendation.castRecommendations) {
        nextOverrides[rec.speaker] = {
          voicePresetId: rec.voicePresetId,
          voiceMode: rec.voiceMode,
        };
      }
      saveLocalCastOverrides(contentId, nextOverrides);
      setLocalCastPatch(nextOverrides);
      onApplyCastRecommendations?.(nextOverrides);
    }

    const appliedLabel = voiceRecommendation.recommendedVoiceLabel;
    setVoiceRecommendation(null);
    showToast(`Đã áp dụng gợi ý giọng đọc "${appliedLabel}".`, 'success');
  };

  const remainingSegmentsToGenerate = useMemo(() => {
    if (!plan) return null;
    if (hasIdbCache || storedMeta?.status === 'complete') {
      return 0;
    }
    const alreadySaved = storedMeta?.segments.length ?? 0;
    return Math.max(0, plan.segments - alreadySaved);
  }, [plan, hasIdbCache, storedMeta]);

  const estimatedWords = useMemo(() => {
    const src = (plan?.spokenPreview || text).trim();
    return src ? src.split(/\s+/).filter(Boolean).length : 0;
  }, [plan?.spokenPreview, text]);
  const estimatedDurationSec = useMemo(
    () => estimatePodcastDurationSec(estimatedWords),
    [estimatedWords]
  );
  const estimatedDurationLabel = useMemo(
    () => formatEstimatedDurationVi(estimatedDurationSec),
    [estimatedDurationSec]
  );

  // Trigger plan + segment synthesis exactly once per explicit click on the parent "Tạo Podcast" button
  useEffect(() => {
    if (
      !autoStartNonce ||
      autoStartNonce === handledAutoStartNonceRef.current ||
      !online ||
      !text.trim() ||
      jobRunning ||
      !plan
    ) {
      return;
    }
    handledAutoStartNonceRef.current = autoStartNonce;
    if (remainingSegmentsToGenerate === 0) {
      showToast(
        'Bản Podcast đã có sẵn — bấm Nghe bản đã lưu (0 lượt TTS).',
        'info'
      );
      return;
    }
    void startSynthesisAndPlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartNonce, online, text, jobRunning, plan, remainingSegmentsToGenerate]);

  const hasCurrentReadyAudio = hasIdbCache || storedMeta?.status === 'complete';
  const hasPreviousVersionAvailable =
    Boolean(savedPodcast?.audioId) &&
    Boolean(plan) &&
    savedPodcast?.audioId !== plan?.audioId &&
    !hasCurrentReadyAudio &&
    (oldAudioHasIdb || oldAudioMeta !== null);

  const staleNotice = useMemo(() => {
    if (!hasPreviousVersionAvailable || !savedPodcast || !plan) {
      return null;
    }
    const calls = remainingSegmentsToGenerate ?? plan.segments;
    if (savedPodcast.voicePresetId !== voicePresetId) {
      return `Bạn vừa đổi giọng đọc. Tạo bản mới (≈ ${calls} lượt TTS) hay giữ nghe bản cũ?`;
    }
    if (pronunciation.length > 0 && savedPodcast.audioTextAt === audioTextAt) {
      return `Cách đọc đã đổi, cần tạo lại giọng để áp dụng (≈ ${calls} lượt TTS).`;
    }
    return `Nội dung đã thay đổi so với bản đã thu âm. Tạo lại (≈ ${calls} lượt TTS) hay giữ bản cũ?`;
  }, [
    hasPreviousVersionAvailable,
    savedPodcast,
    plan,
    remainingSegmentsToGenerate,
    voicePresetId,
    pronunciation.length,
    audioTextAt,
  ]);

  const downloadableBytes =
    mergedBytes ?? playerRef.current?.getMergedMp3Bytes() ?? null;
  const hasStoredAudio =
    hasIdbCache || storedMeta !== null || oldAudioHasIdb || oldAudioMeta !== null;

  const uiStatusLabel = jobRunning
    ? `Đang tạo đoạn ${Math.max(1, progress?.currentSegment ?? 1)}/${Math.max(
        1,
        progress?.totalSegments ?? plan?.segments ?? 1
      )} (nghe được phần đã xong)`
    : hasCurrentReadyAudio
      ? 'Đã có audio'
      : hasPreviousVersionAvailable
        ? 'Đã có bản cũ (nội dung/giọng vừa thay đổi)'
        : 'Chưa có podcast';

  return (
    <Card
      title={mode === 'podcast' ? 'Phòng thu Podcast' : 'Nghe Podcast từ bài viết'}
      subtitle="Đọc nguyên văn bằng MP3 CBR 48 kbps theo từng đoạn; hỗ trợ phối nhạc hiệu mở đầu, nhạc nền và xuất file có nhạc hoặc file gốc."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--color-hairline)]">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold ${
                jobRunning
                  ? 'bg-[#FDF3DF] dark:bg-[#3A2B14] text-[#8A5200] dark:text-[#F0B85A]'
                  : hasCurrentReadyAudio
                    ? 'bg-[#E4EFE6] dark:bg-[#1E3A26] text-[#245C36] dark:text-[#7CD196]'
                    : 'bg-[var(--bg-subtle)] text-[#245C36] dark:text-[#7CD196]'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
              {uiStatusLabel}
            </span>

            {plan ? (
              <span className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--color-ink)] font-medium">
                Nhịp đọc: <strong>{plan.rhythmLabel}</strong>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
            {storedMeta || oldAudioMeta ? (
              <span
                className="inline-flex items-center gap-1 text-[#245C36] dark:text-[#7CD196] font-medium"
                title="Đã lưu trên đám mây Firestore"
              >
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                Đám mây
              </span>
            ) : null}
            {hasIdbCache || oldAudioHasIdb ? (
              <span
                className="inline-flex items-center gap-1 text-[#245C36] dark:text-[#7CD196] font-medium"
                title="Đã cache trên trình duyệt (phát lại 0 lượt TTS)"
              >
                <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
                Trên máy
              </span>
            ) : null}
          </div>
        </div>

        <VoicePicker
          uid={uid}
          voices={voices}
          prebuiltVoices={prebuiltVoices}
          selectedVoiceId={voicePresetId}
          voiceMode={voiceMode}
          voiceOverrides={voiceOverrides}
          disabled={jobRunning}
          online={online}
          onSelectVoice={(nextId) => {
            setPlayingOldVersion(false);
            setVoicePresetId(nextId);
            const target = voices.find((v) => v.id === nextId);
            if (!target?.alternateDeliveryStyle) {
              setVoiceMode('default');
            }
          }}
          onVoiceModeChange={(nextMode) => {
            setPlayingOldVersion(false);
            setVoiceMode(nextMode);
          }}
          onVoiceOverridesChange={setVoiceOverrides}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-[var(--color-muted)]">
            Cần AI đọc qua kịch bản và đề xuất giọng + phân vai phù hợp?
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={recommendingVoice}
            disabled={!online || !text.trim() || jobRunning || recommendingVoice}
            onClick={() => void handleRequestVoiceRecommendation()}
          >
            <Wand2 className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
            AI gợi ý giọng tối ưu
          </Button>
        </div>

        {voiceRecommendation ? (
          <div
            role="region"
            aria-label="Đề xuất phương án giọng tối ưu"
            className="p-3 rounded-[12px] border border-[#245C36]/35 bg-[var(--bg-subtle)] space-y-2.5 text-xs text-[var(--color-ink)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#245C36] dark:text-[#7CD196]">
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                Đề xuất phương án giọng tối ưu
              </span>
              {voiceRecommendation.keySlot !== null ? (
                <KeySlotChip keySlot={voiceRecommendation.keySlot} />
              ) : null}
            </div>

            <div className="p-2.5 rounded-[10px] bg-[var(--bg-card)] border border-[var(--color-hairline)] space-y-1">
              <p>
                <strong>Giọng chính đề xuất:</strong>{' '}
                <span className="text-[#245C36] dark:text-[#7CD196] font-semibold">
                  {voiceRecommendation.recommendedVoiceLabel}
                </span>
                {voiceRecommendation.recommendedVoiceModeLabel ? (
                  <span className="text-[var(--color-muted)]">
                    {' '}
                    ({voiceRecommendation.recommendedVoiceModeLabel})
                  </span>
                ) : null}
              </p>
              <p className="text-[var(--color-muted)]">{voiceRecommendation.reasonVi}</p>
            </div>

            {voiceRecommendation.castRecommendations.length > 0 ? (
              <div className="space-y-1">
                <p className="font-semibold text-[var(--color-ink)]">
                  Phân vai đề xuất ({voiceRecommendation.castRecommendations.length} nhân vật):
                </p>
                <div className="space-y-1">
                  {voiceRecommendation.castRecommendations.map((item) => (
                    <div
                      key={item.speaker}
                      className="p-2 rounded-[8px] bg-[var(--bg-card)] border border-[var(--color-hairline)]"
                    >
                      <span className="font-semibold text-[var(--color-ink)]">
                        {item.speaker}
                      </span>{' '}
                      <span className="text-[var(--color-muted)]">→</span>{' '}
                      <span className="font-semibold text-[#245C36] dark:text-[#7CD196]">
                        {item.voiceLabel}
                      </span>
                      {item.voiceMode === 'alternate' && item.voiceModeLabel ? (
                        <span className="text-[var(--color-muted)]">
                          {' '}
                          ({item.voiceModeLabel})
                        </span>
                      ) : null}
                      <span className="block text-[11px] text-[var(--color-muted)] mt-0.5">
                        {item.reasonVi}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleApplyVoiceRecommendation}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Áp dụng gợi ý
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setVoiceRecommendation(null)}
              >
                Bỏ qua
              </Button>
            </div>
          </div>
        ) : null}

        {plan?.dialogueAnalysis &&
        (plan.dialogueAnalysis.isMultiSpeaker ||
          (plan.dialogueAnalysis.cast.length === 1 &&
            plan.dialogueAnalysis.cast[0].speaker !== 'Người dẫn chuyện')) ? (
          <div className="p-2.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[#245C36]/20 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-ink)]">
                <Users className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                Phân vai hội thoại ({plan.dialogueAnalysis.cast.length} nhân vật)
              </span>
              <span className="text-[11px] text-[var(--color-muted)]">
                Chỉnh giọng từng nhân vật ở bảng Phân vai ngay trên bản thảo
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {plan.dialogueAnalysis.cast.map((member) => {
                const vLabel =
                  voices.find((v) => v.id === member.voicePresetId)?.label ??
                  member.voicePresetId;
                return (
                  <span
                    key={member.speaker}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--bg-card)] border border-[var(--color-hairline)] text-[11px] text-[var(--color-ink)]"
                  >
                    <strong>{member.speaker}</strong>
                    <span className="text-[var(--color-muted)]">→</span>
                    <span className="text-[#245C36] dark:text-[#7CD196] font-medium">{vLabel}</span>
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}

        {staleNotice ? (
          <div className="p-3 rounded-[12px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/40 space-y-2.5 text-xs text-[var(--color-ink)]">
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="w-4 h-4 text-[#8A5200] dark:text-[#F0B85A] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span className="font-medium">{staleNotice}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={!online || jobRunning}
                onClick={() => void startSynthesisAndPlay()}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Tạo lại (≈ {remainingSegmentsToGenerate ?? plan?.segments ?? 1} lượt)
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={jobRunning}
                onClick={() => void handlePlayOldSavedVersion()}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Giữ và nghe bản cũ (0 lượt)
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
            {plan ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] font-semibold text-[#245C36] dark:text-[#7CD196] tabular-nums">
                {remainingSegmentsToGenerate === 0
                  ? `Đã sẵn sàng (${plan.segments} đoạn · ${estimatedDurationLabel} · 0 lượt TTS)`
                  : `Ước tính ${plan.segments} đoạn · ${estimatedDurationLabel} · cần ${remainingSegmentsToGenerate} lượt TTS`}
              </span>
            ) : null}
            {mixSettings.introId !== 'none' ? (
              <span className="inline-flex items-center gap-1 text-xs text-[#245C36] dark:text-[#7CD196] font-medium">
                <Sparkles className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                Nhạc hiệu: {getIntroTrack(mixSettings.introId).name.split('(')[0].trim()}
              </span>
            ) : null}
            {mixSettings.bgmId !== 'none' ? (
              <span className="inline-flex items-center gap-1 text-xs text-[#8A5200] dark:text-[#F0B85A] font-medium">
                <Music2 className="w-3.5 h-3.5 text-[#8A5200] dark:text-[#F0B85A]" aria-hidden="true" />
                Nhạc nền: {getBgmTrack(mixSettings.bgmId).name.split('(')[0].trim()}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {jobRunning ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => abortRef.current?.abort()}
              >
                <Square className="w-4 h-4" aria-hidden="true" />
                Dừng tạo
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={!online || !text.trim()}
                onClick={handleTogglePlayPause}
                className="min-h-[48px] px-5 text-[15px] shadow-sm"
              >
                {playerSnap.isPlaying ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    Tạm dừng
                  </>
                ) : playerSnap.loadedSegmentsCount > 0 ? (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    Tiếp tục phát
                  </>
                ) : remainingSegmentsToGenerate === 0 ? (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    Nghe bản đã lưu (0 lượt)
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                    {plan
                      ? `Tạo giọng đọc (≈ ${remainingSegmentsToGenerate ?? plan.segments} lượt TTS)`
                      : 'Tạo giọng đọc'}
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {plan?.spokenPreview ? (
          <div className="border border-[var(--color-hairline)] rounded-[12px] bg-[var(--bg-subtle)]">
            <button
              type="button"
              onClick={() => setShowSpokenPreview((prev) => !prev)}
              aria-expanded={showSpokenPreview}
              className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-ink)] cursor-pointer"
            >
              <span>
                Văn bản sẽ được đọc
                {pronunciation.length > 0
                  ? ` (đã áp dụng ${pronunciation.length} mục từ điển cách đọc)`
                  : ''}
              </span>
              {showSpokenPreview ? (
                <ChevronUp className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
              )}
            </button>
            {showSpokenPreview ? (
              <div className="px-3 pb-3 pt-1 border-t border-[var(--color-hairline)] text-xs text-[var(--color-ink)] whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
                {plan.spokenPreview}
              </div>
            ) : null}
          </div>
        ) : null}

        {planError ? (
          <p className="text-xs text-[#B42A1B] dark:text-[#FF8A7A]">{planError}</p>
        ) : null}

        {progress && (jobRunning || progress.phase === 'completed') ? (
          <div className="p-3 rounded-[12px] bg-[var(--bg-subtle)] space-y-1.5 text-xs text-[var(--color-ink)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {jobRunning
                  ? progress.phase === 'loading_cache'
                    ? `Đang nạp đoạn ${progress.currentSegment}/${progress.totalSegments} từ kho lưu…`
                    : progress.totalSegments > 0
                      ? `Đang tạo đoạn ${progress.currentSegment}/${progress.totalSegments} · dự kiến nghe ${estimatedDurationLabel} (còn ≈ ${Math.max(
                          1,
                          (progress.totalSegments - progress.currentSegment + 1) * 12
                        )}s)…`
                      : 'Đang chuẩn bị phân đoạn…'
                  : progress.source === 'idb'
                    ? 'Đang phát từ bộ nhớ trên máy (0 lượt TTS).'
                    : progress.source === 'firestore'
                      ? 'Đã nạp bản đọc từ đám mây (0 lượt TTS).'
                      : `Đã tạo xong ${progress.totalSegments} đoạn âm thanh (${estimatedDurationLabel}).`}
              </span>
              <div className="flex items-center gap-1.5">
                {progress.model ? (
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--color-hairline)]">
                    {progress.model}
                  </span>
                ) : null}
                {progress.keySlot !== null ? (
                  <KeySlotChip keySlot={progress.keySlot} />
                ) : null}
              </div>
            </div>
            {progress.totalSegments > 1 ? (
              <div className="w-full h-2 rounded-full bg-[var(--bg-card)] border border-[var(--color-hairline)] overflow-hidden">
                <div
                  className="h-full bg-[#245C36] dark:bg-[#49A668] transition-all duration-200"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        ((jobRunning
                          ? Math.max(0, progress.currentSegment - 1)
                          : progress.totalSegments) /
                          progress.totalSegments) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {cloudFullNotice ? (
          <div className="p-3 rounded-[12px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/40 flex items-start gap-2 text-xs text-[var(--color-ink)]">
            <AlertTriangle
              className="w-4 h-4 text-[#8A5200] dark:text-[#F0B85A] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{cloudFullNotice}</span>
          </div>
        ) : null}

        {/* Phối nhạc hiệu mở đầu và Nhạc nền Podcast */}
        <div className="border border-[var(--color-hairline)] rounded-[12px] bg-[var(--bg-subtle)] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowMixPanel((prev) => !prev)}
            aria-expanded={showMixPanel}
            className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-ink)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
              <span>Phối nhạc hiệu mở đầu &amp; Nhạc nền</span>
              {(mixSettings.introId !== 'none' || mixSettings.bgmId !== 'none') && (
                <span className="px-2 py-0.5 rounded-full bg-[#245C36] dark:bg-[#3A8C55] text-white text-[11px] font-normal">
                  {mixSettings.introId !== 'none' && mixSettings.bgmId !== 'none'
                    ? '2 hiệu ứng'
                    : '1 hiệu ứng'}
                </span>
              )}
            </div>
            {showMixPanel ? (
              <ChevronUp className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
            )}
          </button>

          {showMixPanel ? (
            <div className="p-3.5 space-y-4 text-xs border-t border-[var(--color-hairline)]">
              {/* Intro Selection */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="intro-select" className="font-semibold text-[var(--color-ink)] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                    1. Nhạc hiệu mở đầu (Intro)
                  </label>
                  <span className="text-[11px] text-[var(--color-muted)]">
                    Phát đầu tiên (3–8s) có Fade-in / Fade-out
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    id="intro-select"
                    value={mixSettings.introId}
                    onChange={(e) =>
                      setMixSettings((prev) => ({ ...prev, introId: e.target.value }))
                    }
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-[8px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-xs text-[var(--color-ink)] font-medium focus:outline-none focus:ring-2 focus:ring-[#245C36]"
                  >
                    <option value="none">Không sử dụng (vào thẳng giọng đọc)</option>
                    <optgroup label="Nhạc hiệu Hướng đạo">
                      {INTRO_TRACKS.filter((t) => t.category === 'jingle' && t.id !== 'none').map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} (~{t.durationSec}s)
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Âm thanh không gian &amp; Thiên nhiên">
                      {INTRO_TRACKS.filter((t) => t.category === 'ambient').map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} (~{t.durationSec}s)
                        </option>
                      ))}
                    </optgroup>
                  </select>

                  {mixSettings.introId !== 'none' ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handlePreviewTrack(getIntroTrack(mixSettings.introId))}
                    >
                      {previewingTrackId === mixSettings.introId ? (
                        <>
                          <Square className="w-3.5 h-3.5 text-[#B42A1B] dark:text-[#FF8A7A]" aria-hidden="true" />
                          Dừng
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          Nghe thử
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>

                {mixSettings.introId !== 'none' ? (() => {
                  const introTrack = getIntroTrack(mixSettings.introId);
                  return (
                    <div className="pl-1 space-y-0.5 text-[11px] text-[var(--color-muted)]">
                      <p>{introTrack.description}</p>
                      {introTrack.sourceCredit ? (
                        <p className="text-[10px] text-[var(--color-muted)]">
                          Nguồn mở: {introTrack.sourceCredit} ({introTrack.license})
                        </p>
                      ) : null}
                    </div>
                  );
                })() : null}
              </div>

              {/* BGM Selection */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="bgm-select" className="font-semibold text-[var(--color-ink)] flex items-center gap-1.5">
                    <Music2 className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                    2. Nhạc nền (Background Music)
                  </label>
                  <span className="text-[11px] text-[var(--color-muted)]">
                    Chạy song song với giọng đọc, tự động lặp &amp; Fade-out
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    id="bgm-select"
                    value={mixSettings.bgmId}
                    onChange={(e) =>
                      setMixSettings((prev) => ({ ...prev, bgmId: e.target.value }))
                    }
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-[8px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-xs text-[var(--color-ink)] font-medium focus:outline-none focus:ring-2 focus:ring-[#245C36]"
                  >
                    {BGM_TRACKS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.loopDurationSec > 0 ? `(lặp ${t.loopDurationSec}s)` : ''}
                      </option>
                    ))}
                  </select>

                  {mixSettings.bgmId !== 'none' ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handlePreviewTrack(getBgmTrack(mixSettings.bgmId))}
                    >
                      {previewingTrackId === mixSettings.bgmId ? (
                        <>
                          <Square className="w-3.5 h-3.5 text-[#B42A1B] dark:text-[#FF8A7A]" aria-hidden="true" />
                          Dừng
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          Nghe thử
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>

                {mixSettings.bgmId !== 'none' ? (() => {
                  const bgmTrack = getBgmTrack(mixSettings.bgmId);
                  return (
                    <div className="pl-1 space-y-0.5 text-[11px] text-[var(--color-muted)]">
                      <p>{bgmTrack.description}</p>
                      {bgmTrack.sourceCredit ? (
                        <p className="text-[10px] text-[var(--color-muted)]">
                          Nguồn mở: {bgmTrack.sourceCredit} ({bgmTrack.license})
                        </p>
                      ) : null}
                    </div>
                  );
                })() : null}
              </div>

              {/* Dual Volume Sliders */}
              <div className="pt-2 border-t border-[var(--color-hairline)] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--color-ink)] flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                      Âm lượng giọng đọc:
                    </span>
                    <span className="font-mono font-bold text-[#245C36] dark:text-[#7CD196] tabular-nums">
                      {Math.round(mixSettings.voiceVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(mixSettings.voiceVolume * 100)}
                    onChange={(e) =>
                      setMixSettings((prev) => ({
                        ...prev,
                        voiceVolume: Number(e.target.value) / 100,
                      }))
                    }
                    aria-label="Âm lượng giọng đọc"
                    className="w-full accent-[#245C36] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-[var(--color-muted)]">
                    <span>0% (tắt tiếng)</span>
                    <span>Mặc định 100%</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--color-ink)] flex items-center gap-1">
                      <Volume1 className="w-3.5 h-3.5 text-[#8A5200] dark:text-[#F0B85A]" aria-hidden="true" />
                      Âm lượng nhạc nền:
                    </span>
                    <span className="font-mono font-bold text-[#8A5200] dark:text-[#F0B85A] tabular-nums">
                      {Math.round(mixSettings.bgmVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(mixSettings.bgmVolume * 100)}
                    onChange={(e) =>
                      setMixSettings((prev) => ({
                        ...prev,
                        bgmVolume: Number(e.target.value) / 100,
                      }))
                    }
                    aria-label="Âm lượng nhạc nền"
                    className="w-full accent-[#8A5200] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-[var(--color-muted)]">
                    <span>0%</span>
                    <span>Mặc định 25% (khuyên dùng 20–30%)</span>
                    <span>100%</span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {playerSnap.loadedSegmentsCount > 0 ? (
          <div className="p-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-muted)] tabular-nums">
              <span>
                {(() => {
                  const activeSegSpeaker =
                    plan?.segmentSpeakers?.[playerSnap.activeSegmentIndex]?.speaker;
                  const speakerSuffix = activeSegSpeaker
                    ? ` · ${activeSegSpeaker}`
                    : '';
                  if (playerSnap.isPlayingIntro) {
                    return 'Đang phát nhạc hiệu mở đầu…';
                  }
                  if (playerSnap.isWaitingForNextSegment) {
                    return `Đang chờ đoạn ${playerSnap.activeSegmentIndex + 1}/${playerSnap.totalSegmentsCount}${speakerSuffix}…`;
                  }
                  if (playingOldVersion) {
                    return `Bản cũ · Đoạn ${playerSnap.activeSegmentIndex + 1}/${playerSnap.totalSegmentsCount}${speakerSuffix}`;
                  }
                  return `Đoạn ${playerSnap.activeSegmentIndex + 1}/${playerSnap.totalSegmentsCount}${speakerSuffix}`;
                })()}
              </span>
              <span>
                {formatDurationMs(playerSnap.currentTimeMs)} /{' '}
                {formatDurationMs(playerSnap.totalDurationMs)}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(1000, playerSnap.totalDurationMs)}
              value={Math.min(
                Math.max(1000, playerSnap.totalDurationMs),
                playerSnap.currentTimeMs
              )}
              onChange={(e) => {
                void playerRef.current?.seekToMs(Number(e.target.value));
              }}
              aria-label="Vị trí phát âm thanh"
              className="w-full accent-[#245C36] cursor-pointer"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[0.95, BASE_SPEED, 1.25, 1.5].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => playerRef.current?.setPlaybackRate(rate)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-[8px] text-xs font-semibold cursor-pointer ${
                      Math.abs(playerSnap.playbackRate - rate) < 0.001
                        ? 'bg-[#245C36] dark:bg-[#3A8C55] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--color-ink)]'
                    }`}
                  >
                    {rate === BASE_SPEED ? `${rate}× (chuẩn)` : `${rate}×`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!browserSpeechActive && downloadableBytes ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={exportingMix}
                      onClick={() =>
                        downloadMp3Bytes(
                          downloadableBytes,
                          title || 'hue-tim-podcast'
                        )
                      }
                      title="Tải file giọng đọc MP3 thuần túy (không có nhạc hiệu hay nhạc nền)"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      Tải audio gốc
                    </Button>

                    <Button
                      variant="primary"
                      size="sm"
                      disabled={exportingMix}
                      onClick={handleExportPodcastWithMusic}
                      title="Kết xuất file hoàn chỉnh gồm Nhạc hiệu + Giọng đọc + Nhạc nền"
                    >
                      {exportingMix ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          {exportProgress?.message || 'Đang hòa âm…'}
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" aria-hidden="true" />
                          Tải Podcast có nhạc
                        </>
                      )}
                    </Button>
                  </>
                ) : null}

                {hasStoredAudio ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={exportingMix}
                    onClick={() => void handleDeleteAudio()}
                  >
                    <Trash2 className="w-4 h-4 text-[#B42A1B] dark:text-[#FF8A7A]" aria-hidden="true" />
                    Xóa âm thanh
                  </Button>
                ) : null}
              </div>
            </div>

            {exportingMix && exportProgress ? (
              <div className="pt-2 border-t border-[var(--color-hairline)] space-y-1 text-xs text-[var(--color-ink)]">
                <div className="flex justify-between font-medium">
                  <span>{exportProgress.message}</span>
                  <span className="font-mono text-[#245C36] dark:text-[#7CD196]">{exportProgress.percent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[#245C36] dark:bg-[#3A8C55] transition-all duration-300"
                    style={{ width: `${exportProgress.percent}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : hasStoredAudio && !jobRunning ? (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-[12px] bg-[var(--bg-card)] border border-[var(--color-hairline)]">
            <span className="text-xs text-[var(--color-muted)]">
              Có bản âm thanh đã lưu sẵn cho nội dung này.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {downloadableBytes ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={exportingMix}
                    onClick={() =>
                      downloadMp3Bytes(
                        downloadableBytes,
                        title || 'hue-tim-podcast'
                      )
                    }
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Tải audio gốc
                  </Button>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={exportingMix}
                    onClick={handleExportPodcastWithMusic}
                  >
                    {exportingMix ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        {exportProgress?.message || 'Đang hòa âm…'}
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        Tải Podcast có nhạc
                      </>
                    )}
                  </Button>
                </>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                disabled={exportingMix}
                onClick={() => void handleDeleteAudio()}
              >
                <Trash2 className="w-4 h-4 text-[#B42A1B] dark:text-[#FF8A7A]" aria-hidden="true" />
                Xóa bản lưu cũ
              </Button>
            </div>
          </div>
        ) : null}

        {errorState ? (
          <div className="p-3 rounded-[12px] bg-[#B42A1B]/10 border border-[#B42A1B]/30 space-y-2.5 text-xs text-[var(--color-ink)]">
            <p className="text-[#B42A1B] dark:text-[#FF8A7A] font-medium">{errorState.message}</p>
            <div className="flex flex-wrap gap-2">
              {errorState.canSwitchNextModel ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleSwitchNextModel()}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Tạo lại bằng model kế
                </Button>
              ) : null}

              {errorState.canFallbackBrowserSpeech || errorState.canSwitchNextModel ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleBrowserSpeech}
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Nghe bằng giọng trình duyệt
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void startSynthesisAndPlay()}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Thử lại đoạn còn thiếu
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {browserSpeechActive ? (
          <div className="p-3 rounded-[12px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/40 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-ink)]">
            <span>
              Đang dùng giọng trình duyệt: không lưu được và không tải xuống MP3.
            </span>
            {browserSpeaking ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => speechRef.current?.stop()}
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                Dừng đọc
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleBrowserSpeech}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Đọc lại
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
