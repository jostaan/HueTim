import { normalizeNfc } from '../../shared/vi.ts';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AllowlistParseResult {
  emails: string[];
  invalidCount: number;
}

export function parseAllowlist(raw: string | undefined): AllowlistParseResult {
  if (!raw || typeof raw !== 'string') {
    return { emails: [], invalidCount: 0 };
  }

  const tokens = normalizeNfc(raw)
    .split(/[,;\s]+/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  const seen = new Set<string>();
  const emails: string[] = [];
  let invalidCount = 0;

  for (const token of tokens) {
    if (!EMAIL_PATTERN.test(token)) {
      invalidCount += 1;
      continue;
    }
    if (!seen.has(token)) {
      seen.add(token);
      emails.push(token);
    }
  }

  return { emails, invalidCount };
}

let cachedRaw: string | undefined;
let cachedEmails: string[] = [];

export function getAllowedEmails(): string[] {
  const raw = process.env.ALLOWED_EMAILS;
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const result = parseAllowlist(raw);
    cachedEmails = result.emails;
    if (result.invalidCount > 0) {
      console.warn(
        `[allowlist] Đã bỏ qua ${result.invalidCount} mục sai định dạng trong ALLOWED_EMAILS.`
      );
    }
  }
  return cachedEmails;
}
