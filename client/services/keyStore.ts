import {
  ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT,
  MAX_KEY_LABEL_LENGTH,
  MAX_PERSONAL_KEYS,
  STORAGE_KEYS,
} from '../config/app.ts';
import { normalizeNfc } from '../utils/vi.ts';

export type KeyCheckStatus = 'unchecked' | 'valid' | 'invalid' | 'quota' | 'error';

export interface PersonalKeySlot {
  id: string;
  label: string;
  key: string;
  status: KeyCheckStatus;
  statusMessage?: string;
  lastCheckedAt?: string;
}

export interface KeyStoreState {
  version: 1;
  slots: PersonalKeySlot[];
  allowSystemFallback: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const DEFAULT_STATE: KeyStoreState = {
  version: 1,
  slots: [],
  allowSystemFallback: ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT,
};

function getDefaultStorage(): StorageLike | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function maskPersonalKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 4) {
    return '••••';
  }
  return `••••${trimmed.slice(-4)}`;
}

export function loadKeyStore(storage: StorageLike | null = getDefaultStorage()): KeyStoreState {
  if (!storage) {
    return { ...DEFAULT_STATE, slots: [] };
  }
  try {
    const raw = storage.getItem(STORAGE_KEYS.keys);
    if (!raw) {
      return { ...DEFAULT_STATE, slots: [] };
    }
    const parsed = JSON.parse(raw) as Partial<KeyStoreState>;
    if (parsed.version !== 1 || !Array.isArray(parsed.slots)) {
      return { ...DEFAULT_STATE, slots: [] };
    }
    const slots = parsed.slots
      .slice(0, MAX_PERSONAL_KEYS)
      .filter((s): s is PersonalKeySlot => Boolean(s && typeof s.key === 'string'))
      .map((s) => ({
        id: typeof s.id === 'string' && s.id ? s.id : crypto.randomUUID(),
        label: normalizeNfc(String(s.label ?? '')).slice(0, MAX_KEY_LABEL_LENGTH),
        key: s.key.trim(),
        status: (['unchecked', 'valid', 'invalid', 'quota', 'error'].includes(s.status)
          ? s.status
          : 'unchecked') as KeyCheckStatus,
        statusMessage: typeof s.statusMessage === 'string' ? s.statusMessage : undefined,
        lastCheckedAt: typeof s.lastCheckedAt === 'string' ? s.lastCheckedAt : undefined,
      }));
    return {
      version: 1,
      slots,
      allowSystemFallback:
        typeof parsed.allowSystemFallback === 'boolean'
          ? parsed.allowSystemFallback
          : ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT,
    };
  } catch {
    return { ...DEFAULT_STATE, slots: [] };
  }
}

export function saveKeyStore(
  state: KeyStoreState,
  storage: StorageLike | null = getDefaultStorage()
): KeyStoreState {
  const normalized: KeyStoreState = {
    version: 1,
    slots: state.slots.slice(0, MAX_PERSONAL_KEYS),
    allowSystemFallback: state.allowSystemFallback,
  };
  if (storage) {
    storage.setItem(STORAGE_KEYS.keys, JSON.stringify(normalized));
  }
  return normalized;
}

export function addPersonalKeySlot(
  state: KeyStoreState,
  label: string,
  rawKey: string
): { state: KeyStoreState; error?: string } {
  if (state.slots.length >= MAX_PERSONAL_KEYS) {
    return {
      state,
      error: `Đã đạt tối đa ${MAX_PERSONAL_KEYS} key cá nhân. Hãy xóa bớt trước khi thêm mới.`,
    };
  }

  const trimmedKey = rawKey.trim();
  if (trimmedKey.length < 20 || trimmedKey.length > 200 || /[\s\r\n\t]/.test(trimmedKey)) {
    return {
      state,
      error: 'API key không đúng định dạng (cần 20–200 ký tự, không có khoảng trắng).',
    };
  }

  const cleanLabel =
    normalizeNfc(label.trim()).slice(0, MAX_KEY_LABEL_LENGTH) ||
    `Key số ${state.slots.length + 1}`;

  const nextSlot: PersonalKeySlot = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `key-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: cleanLabel,
    key: trimmedKey,
    status: 'unchecked',
  };

  return {
    state: {
      ...state,
      slots: [...state.slots, nextSlot],
    },
  };
}

export function movePersonalKeySlot(
  state: KeyStoreState,
  index: number,
  direction: -1 | 1
): KeyStoreState {
  const target = index + direction;
  if (index < 0 || index >= state.slots.length || target < 0 || target >= state.slots.length) {
    return state;
  }
  const nextSlots = [...state.slots];
  const [moved] = nextSlots.splice(index, 1);
  nextSlots.splice(target, 0, moved);
  return { ...state, slots: nextSlots };
}

export function removePersonalKeySlot(state: KeyStoreState, index: number): KeyStoreState {
  if (index < 0 || index >= state.slots.length) {
    return state;
  }
  return {
    ...state,
    slots: state.slots.filter((_, i) => i !== index),
  };
}

export function encodePersonalKeysHeader(slots: readonly PersonalKeySlot[]): string {
  const keys = slots.map((s) => s.key);
  const json = JSON.stringify(keys);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
