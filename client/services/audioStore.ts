import {
  Bytes,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AUDIO_CLOUD_MAX_BYTES,
  AUDIO_MP3_KBPS,
  AUDIO_PART_BYTES,
  AUDIO_PARTIAL_TTL_DAYS,
  AUDIO_SAMPLE_RATE,
  LIST_PAGE_SIZE,
} from '../config/app.ts';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './store.ts';

export interface StoredSegmentEntry {
  index: number;
  bytes: number;
  durationMs: number;
  partCount: number;
  charCount: number;
}

export interface StoredAudioMeta {
  audioId: string;
  contentId: string;
  textHash: string;
  model: string;
  voiceKey: string;
  format: 'mp3';
  sampleRate: number;
  kbps: number;
  segments: StoredSegmentEntry[];
  segmentsTotal: number;
  totalBytes: number;
  totalDurationMs: number;
  status: 'partial' | 'complete';
  createdAt?: string;
  updatedAt?: string;
  updatedAtMs: number;
}

export interface CloudAudioUsage {
  audioBytes: number;
  maxBytes: number;
  percent: number;
  nearLimit: boolean;
}

export class AudioCloudFullError extends Error {
  readonly currentBytes: number;
  readonly incomingDeltaBytes: number;
  readonly maxBytes: number;

  constructor(currentBytes: number, incomingDeltaBytes: number, maxBytes: number) {
    super(
      `Kho âm thanh đám mây đã chạm trần ${Math.round(
        maxBytes / (1024 * 1024)
      )} MB. Âm thanh mới tạo vẫn phát và lưu về máy được.`
    );
    this.name = 'AudioCloudFullError';
    this.currentBytes = currentBytes;
    this.incomingDeltaBytes = incomingDeltaBytes;
    this.maxBytes = maxBytes;
  }
}

export function splitMp3IntoParts(
  mp3Bytes: Uint8Array,
  maxPartBytes: number = AUDIO_PART_BYTES
): Uint8Array[] {
  if (mp3Bytes.length === 0) {
    return [];
  }
  const parts: Uint8Array[] = [];
  for (let offset = 0; offset < mp3Bytes.length; offset += maxPartBytes) {
    parts.push(mp3Bytes.subarray(offset, offset + maxPartBytes));
  }
  return parts;
}

export function joinByteParts(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) {
    total += p.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export function computeUsageByteDelta(
  existingSegments: readonly StoredSegmentEntry[],
  segmentIndex: number,
  newBytes: number
): number {
  const prev = existingSegments.find((s) => s.index === segmentIndex);
  const oldBytes = prev ? prev.bytes : 0;
  return newBytes - oldBytes;
}

export function wouldExceedCloudCap(
  currentUsageBytes: number,
  deltaBytes: number,
  maxBytes: number = AUDIO_CLOUD_MAX_BYTES
): boolean {
  return currentUsageBytes + deltaBytes > maxBytes;
}

export function isPartialAudioExpired(
  meta: Pick<StoredAudioMeta, 'status' | 'updatedAtMs'>,
  nowMs: number = Date.now(),
  ttlDays: number = AUDIO_PARTIAL_TTL_DAYS
): boolean {
  if (meta.status !== 'partial') {
    return false;
  }
  const ttlMs = ttlDays * 24 * 60 * 60 * 1000;
  return meta.updatedAtMs > 0 && nowMs - meta.updatedAtMs > ttlMs;
}

function timestampToInfo(value: unknown): { iso?: string; ms: number } {
  if (value instanceof Timestamp) {
    return { iso: value.toDate().toISOString(), ms: value.toMillis() };
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return { iso: value, ms: Number.isFinite(parsed) ? parsed : 0 };
  }
  return { iso: undefined, ms: 0 };
}

function mapDocToAudioMeta(
  audioId: string,
  data: Record<string, unknown>
): StoredAudioMeta {
  const created = timestampToInfo(data.createdAt);
  const updated = timestampToInfo(data.updatedAt);
  const rawSegs = Array.isArray(data.segments) ? data.segments : [];
  const segments: StoredSegmentEntry[] = rawSegs
    .map((entry) => {
      if (!entry || typeof entry !== 'object') {
        return null;
      }
      const rec = entry as Record<string, unknown>;
      return {
        index: Number(rec.index ?? 0),
        bytes: Number(rec.bytes ?? 0),
        durationMs: Number(rec.durationMs ?? 0),
        partCount: Number(rec.partCount ?? 1),
        charCount: Number(rec.charCount ?? 0),
      };
    })
    .filter((s): s is StoredSegmentEntry => s !== null)
    .sort((a, b) => a.index - b.index);

  return {
    audioId,
    contentId: String(data.contentId ?? ''),
    textHash: String(data.textHash ?? ''),
    model: String(data.model ?? ''),
    voiceKey: String(data.voiceKey ?? ''),
    format: 'mp3',
    sampleRate: Number(data.sampleRate ?? AUDIO_SAMPLE_RATE),
    kbps: Number(data.kbps ?? AUDIO_MP3_KBPS),
    segments,
    segmentsTotal: Number(data.segmentsTotal ?? segments.length),
    totalBytes: Number(data.totalBytes ?? 0),
    totalDurationMs: Number(data.totalDurationMs ?? 0),
    status: data.status === 'complete' ? 'complete' : 'partial',
    createdAt: created.iso,
    updatedAt: updated.iso,
    updatedAtMs: updated.ms,
  };
}

export async function getAudioMeta(
  uid: string,
  audioId: string
): Promise<StoredAudioMeta | null> {
  const path = `users/${uid}/audio/${audioId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'audio', audioId));
    if (!snap.exists()) {
      return null;
    }
    return mapDocToAudioMeta(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getCloudAudioUsage(uid: string): Promise<CloudAudioUsage> {
  const path = `users/${uid}/settings/usage`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'usage'));
    const audioBytes = snap.exists()
      ? Math.max(0, Math.floor(Number(snap.data().audioBytes ?? 0)))
      : 0;
    const percent = Math.min(
      100,
      Math.round((audioBytes / AUDIO_CLOUD_MAX_BYTES) * 1000) / 10
    );
    return {
      audioBytes,
      maxBytes: AUDIO_CLOUD_MAX_BYTES,
      percent,
      nearLimit: audioBytes >= AUDIO_CLOUD_MAX_BYTES * 0.8,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface PutSegmentParams {
  audioId: string;
  contentId: string;
  textHash: string;
  model: string;
  voiceKey: string;
  segmentIndex: number;
  segmentsTotal: number;
  durationMs: number;
  charCount: number;
  mp3Bytes: Uint8Array;
}

export async function putAudioSegment(
  uid: string,
  params: PutSegmentParams
): Promise<StoredAudioMeta> {
  const parts = splitMp3IntoParts(params.mp3Bytes, AUDIO_PART_BYTES);
  if (parts.length === 0) {
    throw new Error('Không thể lưu đoạn âm thanh rỗng.');
  }

  const metaRef = doc(db, 'users', uid, 'audio', params.audioId);
  const usageRef = doc(db, 'users', uid, 'settings', 'usage');
  const metaPath = `users/${uid}/audio/${params.audioId}`;

  // Pre-check quota before uploading part blobs
  const [preUsage, preMeta] = await Promise.all([
    getCloudAudioUsage(uid),
    getAudioMeta(uid, params.audioId),
  ]);
  const preDelta = computeUsageByteDelta(
    preMeta?.segments ?? [],
    params.segmentIndex,
    params.mp3Bytes.length
  );
  if (wouldExceedCloudCap(preUsage.audioBytes, preDelta)) {
    throw new AudioCloudFullError(
      preUsage.audioBytes,
      preDelta,
      AUDIO_CLOUD_MAX_BYTES
    );
  }

  // Write binary parts (each <= 700,000 bytes)
  for (let partIdx = 0; partIdx < parts.length; partIdx += 1) {
    const partId = `${params.segmentIndex}-${partIdx}`;
    const partRef = doc(
      db,
      'users',
      uid,
      'audio',
      params.audioId,
      'parts',
      partId
    );
    try {
      await setDoc(partRef, {
        data: Bytes.fromUint8Array(parts[partIdx]),
        seq: partIdx,
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `${metaPath}/parts/${partId}`
      );
    }
  }

  // Atomically update audio meta and user byte usage
  try {
    const updatedMeta = await runTransaction(db, async (tx) => {
      const [metaSnap, usageSnap] = await Promise.all([
        tx.get(metaRef),
        tx.get(usageRef),
      ]);

      const existingMeta = metaSnap.exists()
        ? mapDocToAudioMeta(metaSnap.id, metaSnap.data())
        : null;
      const existingSegments = existingMeta?.segments ?? [];
      const currentUsageBytes = usageSnap.exists()
        ? Math.max(0, Math.floor(Number(usageSnap.data().audioBytes ?? 0)))
        : 0;

      const delta = computeUsageByteDelta(
        existingSegments,
        params.segmentIndex,
        params.mp3Bytes.length
      );
      if (wouldExceedCloudCap(currentUsageBytes, delta)) {
        throw new AudioCloudFullError(
          currentUsageBytes,
          delta,
          AUDIO_CLOUD_MAX_BYTES
        );
      }

      const nextEntry: StoredSegmentEntry = {
        index: params.segmentIndex,
        bytes: params.mp3Bytes.length,
        durationMs: Math.max(0, Math.round(params.durationMs)),
        partCount: parts.length,
        charCount: Math.max(0, Math.round(params.charCount)),
      };

      const nextSegments = [
        ...existingSegments.filter((s) => s.index !== params.segmentIndex),
        nextEntry,
      ].sort((a, b) => a.index - b.index);

      const totalBytes = nextSegments.reduce((sum, s) => sum + s.bytes, 0);
      const totalDurationMs = nextSegments.reduce(
        (sum, s) => sum + s.durationMs,
        0
      );
      const isComplete = nextSegments.length >= params.segmentsTotal;

      const metaPayload = {
        contentId: params.contentId,
        textHash: params.textHash,
        model: existingMeta?.model || params.model,
        voiceKey: params.voiceKey,
        format: 'mp3' as const,
        sampleRate: AUDIO_SAMPLE_RATE,
        kbps: AUDIO_MP3_KBPS,
        segments: nextSegments,
        segmentsTotal: params.segmentsTotal,
        totalBytes,
        totalDurationMs,
        status: isComplete ? ('complete' as const) : ('partial' as const),
        createdAt: metaSnap.exists()
          ? metaSnap.data().createdAt
          : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(metaRef, metaPayload);
      tx.set(usageRef, {
        audioBytes: Math.max(0, currentUsageBytes + delta),
        updatedAt: serverTimestamp(),
      });

      return {
        audioId: params.audioId,
        contentId: params.contentId,
        textHash: params.textHash,
        model: metaPayload.model,
        voiceKey: params.voiceKey,
        format: 'mp3' as const,
        sampleRate: AUDIO_SAMPLE_RATE,
        kbps: AUDIO_MP3_KBPS,
        segments: nextSegments,
        segmentsTotal: params.segmentsTotal,
        totalBytes,
        totalDurationMs,
        status: metaPayload.status,
        updatedAtMs: Date.now(),
      } satisfies StoredAudioMeta;
    });

    return updatedMeta;
  } catch (error) {
    if (error instanceof AudioCloudFullError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, metaPath);
  }
}

export async function getAudioSegmentBytes(
  uid: string,
  audioId: string,
  segmentIndex: number,
  expectedPartCount?: number
): Promise<Uint8Array> {
  const basePath = `users/${uid}/audio/${audioId}/parts`;
  const count = Math.max(1, expectedPartCount ?? 1);
  const chunks: Uint8Array[] = [];

  for (let partIdx = 0; partIdx < count; partIdx += 1) {
    const partId = `${segmentIndex}-${partIdx}`;
    try {
      const snap = await getDoc(
        doc(db, 'users', uid, 'audio', audioId, 'parts', partId)
      );
      if (!snap.exists()) {
        throw new Error(`Thiếu phần âm thanh ${partId} trên Firestore.`);
      }
      const raw = snap.data().data;
      if (raw instanceof Bytes) {
        chunks.push(raw.toUint8Array());
      } else if (raw instanceof Uint8Array) {
        chunks.push(raw);
      } else {
        throw new Error(`Dữ liệu phần âm thanh ${partId} không hợp lệ.`);
      }
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.startsWith('Thiếu phần âm thanh') ||
          error.message.startsWith('Dữ liệu phần âm thanh'))
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `${basePath}/${partId}`);
    }
  }

  return joinByteParts(chunks);
}

export async function deleteStoredAudio(
  uid: string,
  audioId: string
): Promise<void> {
  const metaRef = doc(db, 'users', uid, 'audio', audioId);
  const usageRef = doc(db, 'users', uid, 'settings', 'usage');
  const metaPath = `users/${uid}/audio/${audioId}`;

  try {
    const partSnaps = await getDocs(
      collection(db, 'users', uid, 'audio', audioId, 'parts')
    );
    const docs = partSnaps.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 400)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }

    await runTransaction(db, async (tx) => {
      const [metaSnap, usageSnap] = await Promise.all([
        tx.get(metaRef),
        tx.get(usageRef),
      ]);
      const removedBytes = metaSnap.exists()
        ? Math.max(0, Math.floor(Number(metaSnap.data().totalBytes ?? 0)))
        : 0;
      const currentUsage = usageSnap.exists()
        ? Math.max(0, Math.floor(Number(usageSnap.data().audioBytes ?? 0)))
        : 0;

      if (metaSnap.exists()) {
        tx.delete(metaRef);
      }
      tx.set(usageRef, {
        audioBytes: Math.max(0, currentUsage - removedBytes),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, metaPath);
  }
}

export async function listUserAudioMetas(
  uid: string,
  maxItems: number = LIST_PAGE_SIZE
): Promise<StoredAudioMeta[]> {
  const path = `users/${uid}/audio`;
  const safeLimit = Math.min(LIST_PAGE_SIZE, Math.max(1, maxItems));
  try {
    const q = query(
      collection(db, 'users', uid, 'audio'),
      orderBy('updatedAt', 'desc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToAudioMeta(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function cleanupExpiredPartials(uid: string): Promise<number> {
  const metas = await listUserAudioMetas(uid, LIST_PAGE_SIZE);
  const nowMs = Date.now();
  const expired = metas.filter((m) => isPartialAudioExpired(m, nowMs));
  for (const item of expired) {
    await deleteStoredAudio(uid, item.audioId);
  }
  return expired.length;
}

export async function linkContentPodcastAudio(
  uid: string,
  contentId: string,
  podcast: {
    voicePresetId: string;
    audioId: string;
    audioTextAt?: string;
    lastVoicedAt?: string;
  }
): Promise<void> {
  const path = `users/${uid}/contents/${contentId}`;
  try {
    const contentRef = doc(db, 'users', uid, 'contents', contentId);
    const snap = await getDoc(contentRef);
    if (!snap.exists()) {
      return;
    }
    await updateDoc(contentRef, {
      podcast: {
        voicePresetId: podcast.voicePresetId,
        audioId: podcast.audioId,
        audioTextAt: podcast.audioTextAt ?? new Date().toISOString(),
        lastVoicedAt: podcast.lastVoicedAt ?? new Date().toISOString(),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const AudioStore = {
  getMeta: getAudioMeta,
  putSegment: putAudioSegment,
  getSegment: getAudioSegmentBytes,
  deleteAudio: deleteStoredAudio,
  usage: getCloudAudioUsage,
  listMetas: listUserAudioMetas,
  cleanupExpiredPartials,
  linkContentPodcastAudio,
};
