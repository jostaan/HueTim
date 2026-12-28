import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearLocalDraft,
  DraftSyncController,
  readLocalDraft,
} from './localDraft.ts';

function createMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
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

test('DraftSyncController preserves local draft and forwards background error without unhandled rejection', async () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();

  const errors: unknown[] = [];
  let controller: DraftSyncController<{ title: string }> | null = null;

  try {
    controller = new DraftSyncController<{ title: string }>(
      'cnt_test_bg_err',
      async () => {
        throw new Error('sync failed');
      },
      (err) => {
        errors.push(err);
      }
    );

    controller.scheduleSave({ title: 'Bản nháp thử' });
    const saved = readLocalDraft<{ title: string }>('cnt_test_bg_err');
    assert.equal(saved?.data.title, 'Bản nháp thử');

    await assert.rejects(() => controller!.flush(), /sync failed/);
    const keptAfterFail = readLocalDraft<{ title: string }>('cnt_test_bg_err');
    assert.equal(keptAfterFail?.data.title, 'Bản nháp thử');
    assert.equal(errors.length, 0);
  } finally {
    controller?.dispose();
    clearLocalDraft('cnt_test_bg_err');
    if (prevStorage) {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});

test('DraftSyncController clears local draft after successful flush', async () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();

  const synced: Array<{ title: string }> = [];
  const controller = new DraftSyncController<{ title: string }>(
    'cnt_test_ok',
    async (data) => {
      synced.push(data);
    }
  );

  try {
    controller.scheduleSave({ title: 'Bài hoàn chỉnh' });
    await controller.flush();
    assert.equal(synced.length, 1);
    assert.equal(synced[0].title, 'Bài hoàn chỉnh');
    assert.equal(readLocalDraft('cnt_test_ok'), null);
  } finally {
    controller.dispose();
    clearLocalDraft('cnt_test_ok');
    if (prevStorage) {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});
