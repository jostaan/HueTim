import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DraftSyncController,
  readLocalDraft,
  saveLocalDraft,
} from './localDraft.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('DraftSyncController retains dirty flag and localStorage copy when remote sync fails', async () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  try {
    let attempts = 0;
    let shouldFail = true;
    const controller = new DraftSyncController<{ text: string }>(
      'cnt_sync_fail_1',
      async () => {
        attempts += 1;
        if (shouldFail) {
          throw new Error('network error');
        }
      }
    );

    controller.scheduleSave({ text: 'Bản nháp quan trọng' });
    await assert.rejects(() => controller.flush(), /network error/);
    assert.equal(attempts, 1);

    // Local draft MUST still be preserved after failed cloud sync
    const saved = readLocalDraft<{ text: string }>('cnt_sync_fail_1');
    assert.equal(saved?.data.text, 'Bản nháp quan trọng');

    // Subsequent flush retries because dirty was restored to true
    shouldFail = false;
    await controller.flush();
    assert.equal(attempts, 2);
    assert.equal(readLocalDraft('cnt_sync_fail_1'), null);

    controller.dispose();
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
  }
});

test('saveLocalDraft and readLocalDraft round-trip cleanly', () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  try {
    saveLocalDraft('cnt_rt_1', { outline: '1. Mở đầu', text: 'Nội dung' });
    const loaded = readLocalDraft<{ outline: string; text: string }>('cnt_rt_1');
    assert.equal(loaded?.data.outline, '1. Mở đầu');
    assert.equal(loaded?.data.text, 'Nội dung');
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
  }
});
