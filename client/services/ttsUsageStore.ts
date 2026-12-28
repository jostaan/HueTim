import { STORAGE_KEYS } from '../config/app.ts';

export type TtsUsageSlotKey = 'slot_1' | 'slot_2' | 'slot_3' | 'slot_4' | 'slot_5' | 'sys';

export interface TtsDailyUsageRecord {
  version: 1;
  ptDate: string;
  counts: Partial<Record<TtsUsageSlotKey, number>>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const ptDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getPacificDateKey(now: Date = new Date()): string {
  return ptDateFormatter.format(now);
}

export function keySlotToUsageKey(keySlot: number | 'sys'): TtsUsageSlotKey {
  if (keySlot === 'sys') {
    return 'sys';
  }
  const idx = Math.min(5, Math.max(1, Math.floor(keySlot)));
  return `slot_${idx}` as TtsUsageSlotKey;
}

function getDefaultStorage(): StorageLike | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeTtsUsage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadTtsUsageForToday(
  now: Date = new Date(),
  storage: StorageLike | null = getDefaultStorage()
): TtsDailyUsageRecord {
  const todayPt = getPacificDateKey(now);
  if (!storage) {
    return { version: 1, ptDate: todayPt, counts: {} };
  }
  try {
    const raw = storage.getItem(STORAGE_KEYS.ttsUsage);
    if (!raw) {
      return { version: 1, ptDate: todayPt, counts: {} };
    }
    const parsed = JSON.parse(raw) as Partial<TtsDailyUsageRecord>;
    if (parsed.version !== 1 || parsed.ptDate !== todayPt || !parsed.counts) {
      return { version: 1, ptDate: todayPt, counts: {} };
    }
    const cleanCounts: Partial<Record<TtsUsageSlotKey, number>> = {};
    const validKeys: readonly TtsUsageSlotKey[] = [
      'slot_1',
      'slot_2',
      'slot_3',
      'slot_4',
      'slot_5',
      'sys',
    ];
    for (const k of validKeys) {
      const val = parsed.counts[k];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        cleanCounts[k] = Math.floor(val);
      }
    }
    return {
      version: 1,
      ptDate: todayPt,
      counts: cleanCounts,
    };
  } catch {
    return { version: 1, ptDate: todayPt, counts: {} };
  }
}

export function recordTtsCallUsage(
  keySlot: number | 'sys',
  now: Date = new Date(),
  storage: StorageLike | null = getDefaultStorage()
): TtsDailyUsageRecord {
  const record = loadTtsUsageForToday(now, storage);
  const slotKey = keySlotToUsageKey(keySlot);
  const next: TtsDailyUsageRecord = {
    version: 1,
    ptDate: record.ptDate,
    counts: {
      ...record.counts,
      [slotKey]: (record.counts[slotKey] ?? 0) + 1,
    },
  };
  if (storage) {
    try {
      storage.setItem(STORAGE_KEYS.ttsUsage, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  notifyListeners();
  return next;
}
