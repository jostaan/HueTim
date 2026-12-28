export interface IntroTrackItem {
  id: string;
  name: string;
  category: 'jingle' | 'ambient';
  description: string;
  durationSec: number;
  fileUrl: string | null;
  sourceCredit: string;
  license: string;
}

export interface BgmTrackItem {
  id: string;
  name: string;
  description: string;
  loopDurationSec: number;
  defaultVolume: number;
  fileUrl: string | null;
  sourceCredit: string;
  license: string;
}

export const INTRO_TRACKS: readonly IntroTrackItem[] = [
  {
    id: 'none',
    name: 'Không sử dụng',
    category: 'jingle',
    description: 'Không phát nhạc hiệu, vào thẳng giọng đọc.',
    durationSec: 0,
    fileUrl: null,
    sourceCredit: '',
    license: '',
  },
  {
    id: 'scout-call',
    name: 'Tiếng gọi Hướng đạo (Morse & Kèn)',
    category: 'jingle',
    description:
      'Tín hiệu Morse nối tiếp tiếng kèn đồng tập hợp dã ngoại tự nhiên (~5,7s).',
    durationSec: 5.7,
    fileUrl: '/audio/intro-scout-call.mp3',
    sourceCredit: 'Moodist (Morse) & Wikimedia Commons (Assembly Bugle Call)',
    license: 'MIT / Public Domain',
  },
  {
    id: 'scout-chime',
    name: 'Chuông Hướng đạo (Koshi Chime)',
    category: 'jingle',
    description:
      'Tiếng chuông gió Koshi ngân vang thanh thoát, trong trẻo và trang nhã (~4,7s).',
    durationSec: 4.7,
    fileUrl: '/audio/intro-scout-chime.mp3',
    sourceCredit: 'Wikimedia Commons (Windglockenspiel Koshi)',
    license: 'CC0 (Public Domain)',
  },
  {
    id: 'camp-horn',
    name: 'Kèn hiệu họp bạn (Bugle Call)',
    category: 'jingle',
    description:
      'Tiếng kèn đồng thật tập hợp đoàn sinh dưới cờ buổi sáng (~6,3s).',
    durationSec: 6.3,
    fileUrl: '/audio/intro-camp-horn.mp3',
    sourceCredit: 'Wikimedia Commons (Assembly Bugle Call)',
    license: 'Public Domain',
  },
  {
    id: 'campfire-spark',
    name: 'Lửa trại bập bùng (Củi cháy)',
    category: 'ambient',
    description:
      'Âm thanh củi cháy lách tách thật bên ánh lửa đêm dã ngoại (~5,9s).',
    durationSec: 5.9,
    fileUrl: '/audio/intro-campfire-spark.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'forest-stream',
    name: 'Suối rừng róc rách',
    category: 'ambient',
    description:
      'Tiếng nước suối chảy qua ghềnh đá trong rừng tự nhiên (~5,9s).',
    durationSec: 5.9,
    fileUrl: '/audio/intro-forest-stream.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'pine-rain',
    name: 'Mưa rơi rừng thông',
    category: 'ambient',
    description:
      'Tiếng mưa rơi êm dịu trên tán lá rừng xanh (~5,6s).',
    durationSec: 5.6,
    fileUrl: '/audio/intro-pine-rain.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'morning-birds',
    name: 'Chim hót sớm mai',
    category: 'ambient',
    description:
      'Tiếng chim rừng hót rộn rã đón bình minh nơi đất trại (~5,3s).',
    durationSec: 5.3,
    fileUrl: '/audio/intro-morning-birds.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'city-steps',
    name: 'Nhịp sống phố thị',
    category: 'ambient',
    description:
      'Âm thanh đường phố sinh động, bước chân và nhịp sống đời thường (~5,1s).',
    durationSec: 5.1,
    fileUrl: '/audio/intro-city-steps.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
] as const;

export const BGM_TRACKS: readonly BgmTrackItem[] = [
  {
    id: 'none',
    name: 'Không sử dụng',
    description: 'Chỉ nghe giọng đọc thuần túy, không có nhạc nền.',
    loopDurationSec: 0,
    defaultVolume: 0,
    fileUrl: null,
    sourceCredit: '',
    license: '',
  },
  {
    id: 'acoustic-warm',
    name: 'Acoustic mộc mạc (Guitar ấm áp)',
    description:
      'Độc tấu guitar mộc dịu dàng, ấm cúng cho tâm tình bên lửa trại.',
    loopDurationSec: 22.1,
    defaultVolume: 0.25,
    fileUrl: '/audio/bgm-acoustic-warm.mp3',
    sourceCredit: 'Jason Shaw – Acoustic Meditation (Audionautix)',
    license: 'CC BY 3.0 US',
  },
  {
    id: 'piano-reflective',
    name: 'Piano sâu lắng (Gymnopédie No. 1)',
    description:
      'Giai điệu piano cổ điển tha thiết, lắng đọng cho bài suy niệm và hồi ký.',
    loopDurationSec: 22.1,
    defaultVolume: 0.24,
    fileUrl: '/audio/bgm-piano-reflective.mp3',
    sourceCredit: 'Kevin MacLeod – Gymnopédie No. 1 (Incompetech)',
    license: 'CC BY 3.0',
  },
  {
    id: 'inspiring-anthem',
    name: 'Truyền cảm hứng (Tự hào, dâng trào)',
    description:
      'Hòa âm hiện đại dâng trào cảm xúc, khơi gợi tinh thần dấn thân Hướng đạo.',
    loopDurationSec: 22.1,
    defaultVolume: 0.22,
    fileUrl: '/audio/bgm-inspiring-anthem.mp3',
    sourceCredit: 'Rafael Krux – Inspiring Teaser (Orchestralis)',
    license: 'CC BY 4.0',
  },
  {
    id: 'cheerful-camp',
    name: 'Tươi vui sinh hoạt (Acoustic rộn ràng)',
    description:
      'Nhịp điệu guitar tươi sáng, phóng khoáng cho bản tin trại và sinh hoạt.',
    loopDurationSec: 20.1,
    defaultVolume: 0.24,
    fileUrl: '/audio/bgm-cheerful-camp.mp3',
    sourceCredit: 'Jason Shaw – Green Leaves (Audionautix)',
    license: 'CC BY 3.0 US',
  },
  {
    id: 'nature-relax',
    name: 'Thiên nhiên thư giãn (Gió thổi rừng cây)',
    description:
      'Tiếng gió thoảng qua tán lá rừng dịu êm, nhẹ nhàng làm nền cho lời kể.',
    loopDurationSec: 20.1,
    defaultVolume: 0.22,
    fileUrl: '/audio/bgm-nature-relax.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'scout-bells',
    name: 'Chuông ngân thanh thoát (Koshi Chimes)',
    description:
      'Âm thanh chuông gió Koshi ngân vang thanh tịnh, không lấn át lời nói.',
    loopDurationSec: 18.0,
    defaultVolume: 0.22,
    fileUrl: '/audio/bgm-scout-bells.mp3',
    sourceCredit: 'Wikimedia Commons (Windglockenspiel Koshi)',
    license: 'CC0 (Public Domain)',
  },
  {
    id: 'bgm-campfire',
    name: 'Lửa trại đêm dã ngoại (Nhạc hiệu nền)',
    description:
      'Tiếng củi cháy tí tách ấm áp lặp liên tục suốt thời lượng phát.',
    loopDurationSec: 20.1,
    defaultVolume: 0.25,
    fileUrl: '/audio/bgm-campfire.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'bgm-forest-stream',
    name: 'Suối rừng róc rách (Nhạc hiệu nền)',
    description:
      'Tiếng suối chảy êm đềm nối vòng liền mạch, thư thái tinh thần.',
    loopDurationSec: 20.1,
    defaultVolume: 0.24,
    fileUrl: '/audio/bgm-forest-stream.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
  {
    id: 'bgm-pine-rain',
    name: 'Mưa rơi rừng thông (Nhạc hiệu nền)',
    description:
      'Tiếng mưa rừng nhẹ nhàng lặp mượt mà, phù hợp chuyên mục tâm tình.',
    loopDurationSec: 20.1,
    defaultVolume: 0.24,
    fileUrl: '/audio/bgm-pine-rain.mp3',
    sourceCredit: 'Moodist Open Audio Library',
    license: 'MIT / Pixabay Content',
  },
] as const;

export function getIntroTrack(id: string): IntroTrackItem {
  return INTRO_TRACKS.find((t) => t.id === id) ?? INTRO_TRACKS[0];
}

export function getBgmTrack(id: string): BgmTrackItem {
  return BGM_TRACKS.find((t) => t.id === id) ?? BGM_TRACKS[0];
}

// In-memory cache for fetched MP3 bytes & decoded AudioBuffers
const rawFileCache = new Map<string, ArrayBuffer>();
const inFlightFetchCache = new Map<string, Promise<ArrayBuffer>>();

export async function fetchTrackMp3Bytes(fileUrl: string): Promise<ArrayBuffer> {
  const cached = rawFileCache.get(fileUrl);
  if (cached) {
    return cached.slice(0);
  }
  const existingFlight = inFlightFetchCache.get(fileUrl);
  if (existingFlight) {
    const buf = await existingFlight;
    return buf.slice(0);
  }
  const promise = fetch(fileUrl)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Không tải được tệp âm thanh (${res.status}).`);
      }
      const buf = await res.arrayBuffer();
      rawFileCache.set(fileUrl, buf);
      return buf;
    })
    .finally(() => {
      inFlightFetchCache.delete(fileUrl);
    });

  inFlightFetchCache.set(fileUrl, promise);
  const result = await promise;
  return result.slice(0);
}

export async function decodeTrackAudioBuffer(
  track: IntroTrackItem | BgmTrackItem,
  audioCtx: BaseAudioContext
): Promise<AudioBuffer | null> {
  if (!track.fileUrl || track.id === 'none') {
    return null;
  }
  const bytes = await fetchTrackMp3Bytes(track.fileUrl);
  return audioCtx.decodeAudioData(bytes);
}

// Dedicated single-source player for previewing library items
let previewContext: AudioContext | null = null;
let activePreviewSource: AudioBufferSourceNode | null = null;
let previewRequestToken = 0;

export function playLibraryPreview(
  track: IntroTrackItem | BgmTrackItem,
  volume = 0.55,
  onEnd?: () => void,
  onError?: (err: Error) => void
): () => void {
  stopLibraryPreview();

  if (track.id === 'none' || !track.fileUrl) {
    onEnd?.();
    return () => {};
  }

  const AudioCtxClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxClass) {
    onEnd?.();
    return () => {};
  }

  if (!previewContext || previewContext.state === 'closed') {
    previewContext = new AudioCtxClass();
  } else if (previewContext.state === 'suspended') {
    void previewContext.resume();
  }

  const ctx = previewContext;
  const myToken = ++previewRequestToken;

  void decodeTrackAudioBuffer(track, ctx)
    .then((audioBuffer) => {
      if (!audioBuffer || myToken !== previewRequestToken) {
        return;
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.loop = 'loopDurationSec' in track && track.loopDurationSec > 0;

      const gain = ctx.createGain();
      const targetVol = Math.max(0, Math.min(1, volume));
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.08);

      source.connect(gain);
      gain.connect(ctx.destination);

      source.onended = () => {
        if (activePreviewSource === source) {
          activePreviewSource = null;
        }
        if (myToken === previewRequestToken) {
          onEnd?.();
        }
      };

      source.start();
      activePreviewSource = source;
    })
    .catch((err) => {
      if (myToken === previewRequestToken) {
        onEnd?.();
        onError?.(
          err instanceof Error ? err : new Error('Không phát được âm thanh thử.')
        );
      }
    });

  return () => {
    if (myToken === previewRequestToken) {
      stopLibraryPreview();
    }
  };
}

export function stopLibraryPreview(): void {
  previewRequestToken += 1;
  if (activePreviewSource) {
    try {
      activePreviewSource.stop();
      activePreviewSource.disconnect();
    } catch {
      // Ignore
    }
    activePreviewSource = null;
  }
}
