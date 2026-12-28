export {
  compareVi,
  formatDateVi,
  formatTime24Vi,
  normalizeForSearch,
  normalizeNfc,
  stripVietnameseAccents,
  viCollator,
} from '../../shared/vi.ts';
import { normalizeNfc } from '../../shared/vi.ts';

const EMBEDDED_WEBVIEW_PATTERN =
  /\b(Zalo|ZaloTheme|FBAN|FBAV|Instagram|Line\/|MicroMessenger)\b/i;

export function isEmbeddedWebView(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return EMBEDDED_WEBVIEW_PATTERN.test(ua);
}

export function normalizeStringFieldsNfc<T extends Record<string, unknown>>(
  input: T
): T {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string') {
      output[key] = normalizeNfc(value);
    } else if (Array.isArray(value)) {
      output[key] = value.map((item) =>
        typeof item === 'string' ? normalizeNfc(item) : item
      );
    } else {
      output[key] = value;
    }
  }
  return output as T;
}
