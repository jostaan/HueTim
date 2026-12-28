import { AUDIO_LOCAL_CACHE, AUDIO_LOCAL_MAX_BYTES } from '../config/app.ts';

export interface CachedAudioEntry {
  audioId: string;
  contentId: string;
  title: string;
  voicePresetId: string;
  model: string;
  mp3Bytes: Uint8Array;
  totalDurationMs: number;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface LocalCacheIndexEntry {
  audioId: string;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface LocalCacheSummary {
  count: number;
  totalBytes: number;
  maxBytes: number;
  estimateUsageBytes: number | null;
  estimateQuotaBytes: number | null;
  persisted: boolean | null;
}

const DB_NAME = 'huetim_audio_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

export function planLruEvictions(
  existing: readonly LocalCacheIndexEntry[],
  incomingBytes: number,
  maxBytes: number = AUDIO_LOCAL_MAX_BYTES
): string[] {
  if (incomingBytes > maxBytes) {
    return [];
  }
  const sorted = [...existing].sort(
    (a, b) => a.lastAccessedAt - b.lastAccessedAt
  );
  let total = sorted.reduce((sum, item) => sum + item.sizeBytes, 0);
  const toEvict: string[] = [];

  for (const item of sorted) {
    if (total + incomingBytes <= maxBytes) {
      break;
    }
    toEvict.push(item.audioId);
    total -= item.sizeBytes;
  }

  return toEvict;
}

function hasIndexedDb(): boolean {
  return (
    AUDIO_LOCAL_CACHE &&
    typeof indexedDB !== 'undefined' &&
    indexedDB !== null
  );
}

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'audioId' });
        store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Không mở được bộ nhớ IndexedDB.'));
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Lỗi thao tác IndexedDB.'));
  });
}

export async function getCachedAudio(
  audioId: string
): Promise<CachedAudioEntry | null> {
  if (!hasIndexedDb()) {
    return null;
  }
  try {
    const db = await openAudioDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const entry = (await txPromise(store.get(audioId))) as
      | CachedAudioEntry
      | undefined;
    if (!entry) {
      db.close();
      return null;
    }
    const touched: CachedAudioEntry = {
      ...entry,
      mp3Bytes:
        entry.mp3Bytes instanceof Uint8Array
          ? entry.mp3Bytes
          : new Uint8Array(entry.mp3Bytes),
      lastAccessedAt: Date.now(),
    };
    await txPromise(store.put(touched));
    db.close();
    return touched;
  } catch {
    return null;
  }
}

export async function putCachedAudio(
  entry: Omit<CachedAudioEntry, 'lastAccessedAt' | 'sizeBytes'>
): Promise<boolean> {
  if (!hasIndexedDb()) {
    return false;
  }
  const sizeBytes = entry.mp3Bytes.byteLength;
  if (sizeBytes <= 0 || sizeBytes > AUDIO_LOCAL_MAX_BYTES) {
    return false;
  }

  try {
    const db = await openAudioDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const all = (await txPromise(store.getAll())) as CachedAudioEntry[];

    const existingWithoutIncoming = all
      .filter((item) => item.audioId !== entry.audioId)
      .map((item) => ({
        audioId: item.audioId,
        sizeBytes: item.sizeBytes,
        lastAccessedAt: item.lastAccessedAt,
      }));

    const evictIds = planLruEvictions(
      existingWithoutIncoming,
      sizeBytes,
      AUDIO_LOCAL_MAX_BYTES
    );

    for (const id of evictIds) {
      await txPromise(store.delete(id));
    }

    const record: CachedAudioEntry = {
      ...entry,
      sizeBytes,
      lastAccessedAt: Date.now(),
    };
    await txPromise(store.put(record));
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function deleteCachedAudio(audioId: string): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }
  try {
    const db = await openAudioDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await txPromise(tx.objectStore(STORE_NAME).delete(audioId));
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function clearAllCachedAudio(): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }
  try {
    const db = await openAudioDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await txPromise(tx.objectStore(STORE_NAME).clear());
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function getLocalCacheSummary(): Promise<LocalCacheSummary> {
  let count = 0;
  let totalBytes = 0;

  if (hasIndexedDb()) {
    try {
      const db = await openAudioDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const all = (await txPromise(
        tx.objectStore(STORE_NAME).getAll()
      )) as CachedAudioEntry[];
      count = all.length;
      totalBytes = all.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
      db.close();
    } catch {
      // Ignore
    }
  }

  let estimateUsageBytes: number | null = null;
  let estimateQuotaBytes: number | null = null;
  let persisted: boolean | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        estimateUsageBytes =
          typeof est.usage === 'number' ? est.usage : null;
        estimateQuotaBytes =
          typeof est.quota === 'number' ? est.quota : null;
      }
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore storage estimate failure
    }
  }

  return {
    count,
    totalBytes,
    maxBytes: AUDIO_LOCAL_MAX_BYTES,
    estimateUsageBytes,
    estimateQuotaBytes,
    persisted,
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getCachedSampleAudio(
  sampleKey: string
): Promise<CachedAudioEntry | null> {
  return getCachedAudio(`sample:${sampleKey}`);
}

export async function putCachedSampleAudio(
  sampleKey: string,
  mp3Bytes: Uint8Array,
  totalDurationMs: number,
  voicePresetId = 'sample',
  model = 'tts'
): Promise<boolean> {
  return putCachedAudio({
    audioId: `sample:${sampleKey}`,
    contentId: 'voice-sample',
    title: 'Nghe thử giọng',
    voicePresetId,
    model,
    mp3Bytes,
    totalDurationMs,
  });
}

export async function listCachedAudioSizes(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!hasIndexedDb()) {
    return map;
  }
  try {
    const db = await openAudioDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const all = (await txPromise(
      tx.objectStore(STORE_NAME).getAll()
    )) as CachedAudioEntry[];
    for (const item of all) {
      if (item.audioId && !item.audioId.startsWith('sample:')) {
        map.set(item.audioId, Number(item.sizeBytes ?? item.mp3Bytes?.byteLength ?? 0));
      }
    }
    db.close();
  } catch {
    // Ignore IDB errors
  }
  return map;
}

