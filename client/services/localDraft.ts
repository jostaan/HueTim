import { AUTOSAVE_DEBOUNCE_MS, STORAGE_KEYS } from '../config/app.ts';

export interface LocalDraftRecord<T = unknown> {
  contentId: string;
  data: T;
  updatedAt: number;
}

function getDraftKey(contentId: string): string {
  return `${STORAGE_KEYS.draftPrefix}${contentId}`;
}

export function saveLocalDraft<T>(contentId: string, data: T): LocalDraftRecord<T> {
  const record: LocalDraftRecord<T> = {
    contentId,
    data,
    updatedAt: Date.now(),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getDraftKey(contentId), JSON.stringify(record));
    }
  } catch {
    // Ignore storage quota errors
  }
  return record;
}

export function readLocalDraft<T>(contentId: string): LocalDraftRecord<T> | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(getDraftKey(contentId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as LocalDraftRecord<T>;
    if (!parsed || typeof parsed.updatedAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalDraft(contentId: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(getDraftKey(contentId));
    }
  } catch {
    // Ignore
  }
}

export function pickNewerDraft<T>(
  localDraft: LocalDraftRecord<T> | null,
  remoteData: T | null,
  remoteUpdatedAtMs: number
): { source: 'local' | 'remote'; data: T | null } {
  if (localDraft && localDraft.updatedAt > remoteUpdatedAtMs) {
    return { source: 'local', data: localDraft.data };
  }
  return { source: 'remote', data: remoteData };
}

export class DraftSyncController<T> {
  private readonly contentId: string;
  private readonly syncRemote: (data: T) => Promise<void>;
  private readonly onSyncError?: (error: unknown) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latestData: T | null = null;
  private dirty = false;
  private disposed = false;

  constructor(
    contentId: string,
    syncRemote: (data: T) => Promise<void>,
    onSyncError?: (error: unknown) => void
  ) {
    this.contentId = contentId;
    this.syncRemote = syncRemote;
    this.onSyncError = onSyncError;
  }

  scheduleSave(data: T): void {
    if (this.disposed) {
      return;
    }
    this.latestData = data;
    this.dirty = true;
    saveLocalDraft(this.contentId, data);

    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      void this.flush().catch((error) => {
        this.onSyncError?.(error);
      });
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty || this.latestData === null) {
      return;
    }
    const snapshot = this.latestData;
    this.dirty = false;
    try {
      await this.syncRemote(snapshot);
    } catch (error) {
      // Restore dirty flag so a subsequent blur/flush/save retries syncing this draft.
      this.dirty = true;
      throw error;
    }
    if (!this.dirty) {
      clearLocalDraft(this.contentId);
    }
  }

  attachLifecycleListeners(): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }
    const handleBlur = () => {
      void this.flush().catch((error) => {
        this.onSyncError?.(error);
      });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void this.flush().catch((error) => {
          this.onSyncError?.(error);
        });
      }
    };
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

export interface LocalCastEntry {
  voicePresetId: string;
  voiceMode?: 'default' | 'alternate';
}

export function readLocalCastOverrides(
  contentId: string
): Record<string, LocalCastEntry> {
  try {
    if (typeof localStorage === 'undefined' || !contentId) {
      return {};
    }
    const raw = localStorage.getItem(`${STORAGE_KEYS.castPrefix}${contentId}`);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, LocalCastEntry> = {};
    for (const [speaker, val] of Object.entries(parsed)) {
      if (
        speaker.trim() &&
        val &&
        typeof val === 'object' &&
        !Array.isArray(val)
      ) {
        const rec = val as Record<string, unknown>;
        if (typeof rec.voicePresetId === 'string' && rec.voicePresetId.trim()) {
          out[speaker.normalize('NFC')] = {
            voicePresetId: rec.voicePresetId.trim(),
            voiceMode: rec.voiceMode === 'alternate' ? 'alternate' : 'default',
          };
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLocalCastOverrides(
  contentId: string,
  overrides: Record<string, LocalCastEntry>
): void {
  try {
    if (typeof localStorage === 'undefined' || !contentId) {
      return;
    }
    const key = `${STORAGE_KEYS.castPrefix}${contentId}`;
    if (Object.keys(overrides).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(overrides));
    }
  } catch {
    // Ignore storage quota errors
  }
}
