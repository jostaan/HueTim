import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPersonalKeySlot,
  loadKeyStore,
  maskPersonalKey,
  movePersonalKeySlot,
  removePersonalKeySlot,
  saveKeyStore,
  type StorageLike,
} from './keyStore.ts';
import { MAX_PERSONAL_KEYS } from '../config/app.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

test('keyStore enforces maximum of 5 personal keys and preserves reorder order', () => {
  const storage = createMemoryStorage();
  let state = loadKeyStore(storage);

  for (let i = 1; i <= MAX_PERSONAL_KEYS; i += 1) {
    const res = addPersonalKeySlot(
      state,
      `Key ${i}`,
      `AIzaSyTestKeyNumber00000000000${i}`
    );
    assert.equal(res.error, undefined);
    state = res.state;
  }
  assert.equal(state.slots.length, 5);

  const sixth = addPersonalKeySlot(
    state,
    'Key 6',
    'AIzaSyTestKeyNumber000000000006'
  );
  assert.ok(sixth.error);
  assert.equal(sixth.state.slots.length, 5);

  state = movePersonalKeySlot(state, 2, -1); // move #3 up to #2
  assert.equal(state.slots[1].label, 'Key 3');
  assert.equal(state.slots[2].label, 'Key 2');

  state = movePersonalKeySlot(state, 0, 1); // move #1 down to #2
  assert.equal(state.slots[0].label, 'Key 3');
  assert.equal(state.slots[1].label, 'Key 1');

  state = removePersonalKeySlot(state, 0);
  assert.equal(state.slots.length, 4);

  saveKeyStore(state, storage);
  const reloaded = loadKeyStore(storage);
  assert.equal(reloaded.slots.length, 4);
  assert.equal(reloaded.slots[0].label, 'Key 1');
});

test('maskPersonalKey only reveals last 4 characters', () => {
  assert.equal(maskPersonalKey('AIzaSyTestSecretKey1234'), '••••1234');
});
