import crypto from 'node:crypto';

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 4) {
    return '••••';
  }
  return `••••${trimmed.slice(-4)}`;
}

export function isValidKeyFormat(key: string): boolean {
  if (typeof key !== 'string') {
    return false;
  }
  const trimmed = key.trim();
  return (
    trimmed.length >= 20 &&
    trimmed.length <= 200 &&
    !/[\s\r\n\t]/.test(trimmed)
  );
}

export function getKeyCooldownId(key: string | null): string {
  if (!key) {
    return 'sys';
  }
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 8);
}

export function redactKeysFromText(
  message: string,
  extraKeys: readonly string[] = []
): string {
  let sanitized = message.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[ĐÃ CHE KHÓA]');
  for (const key of extraKeys) {
    const trimmed = key.trim();
    if (trimmed.length >= 6) {
      sanitized = sanitized.split(trimmed).join('[ĐÃ CHE KHÓA]');
    }
  }
  return sanitized;
}
