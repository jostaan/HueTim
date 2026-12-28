import { MAX_ERROR_LOG_ENTRIES, STORAGE_KEYS } from '../config/app.ts';

export interface ErrorLogEntry {
  at: string;
  source: string;
  code: string;
  message: string;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let initialized = false;

function readPersonalKeyStrings(): string[] {
  try {
    if (typeof localStorage === 'undefined') {
      return [];
    }
    const raw = localStorage.getItem(STORAGE_KEYS.keys);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as { slots?: Array<{ key?: string }> };
    if (!Array.isArray(parsed.slots)) {
      return [];
    }
    return parsed.slots
      .map((slot) => (typeof slot?.key === 'string' ? slot.key.trim() : ''))
      .filter((k) => k.length >= 6);
  } catch {
    return [];
  }
}

export function sanitizeErrorMessage(raw: string): string {
  let clean = raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[ĐÃ CHE KHÓA]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [ĐÃ CHE TOKEN]');

  for (const key of readPersonalKeyStrings()) {
    clean = clean.split(key).join('[ĐÃ CHE KHÓA]');
  }

  clean = clean.replace(/\s+/g, ' ').trim();
  if (clean.length > 220) {
    return `${clean.slice(0, 220)}…`;
  }
  return clean;
}

export function getErrorLogs(): ErrorLogEntry[] {
  try {
    if (typeof localStorage === 'undefined') {
      return [];
    }
    const raw = localStorage.getItem(STORAGE_KEYS.errorLog);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ErrorLogEntry[]) : [];
  } catch {
    return [];
  }
}

function saveErrorLogs(entries: ErrorLogEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') {
      return;
    }
    localStorage.setItem(
      STORAGE_KEYS.errorLog,
      JSON.stringify(entries.slice(-MAX_ERROR_LOG_ENTRIES))
    );
  } catch {
    // Ignore storage quota errors inside error logger
  }
  for (const listener of listeners) {
    listener();
  }
}

export function recordError(
  source: string,
  code: string,
  message: string
): void {
  const entry: ErrorLogEntry = {
    at: new Date().toISOString(),
    source: source.slice(0, 40),
    code: code.slice(0, 40),
    message: sanitizeErrorMessage(message),
  };
  const current = getErrorLogs();
  current.push(entry);
  saveErrorLogs(current.slice(-MAX_ERROR_LOG_ENTRIES));
}

export function clearErrorLogs(): void {
  saveErrorLogs([]);
}

export function formatErrorLogsForCopy(): string {
  const entries = getErrorLogs();
  if (entries.length === 0) {
    return 'Chưa có lỗi nào được ghi nhận.';
  }
  return entries
    .map((e) => `[${e.at}] (${e.source} | ${e.code}) ${e.message}`)
    .join('\n');
}

export function subscribeErrorLogs(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function initGlobalErrorLogging(): void {
  if (initialized || typeof window === 'undefined') {
    return;
  }
  initialized = true;

  window.addEventListener('error', (event) => {
    recordError(
      'window.onerror',
      'RUNTIME',
      event.message || 'Lỗi thực thi trình duyệt'
    );
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error ? reason.message : String(reason ?? 'Promise lỗi');
    recordError('unhandledrejection', 'PROMISE', msg);
  });
}
