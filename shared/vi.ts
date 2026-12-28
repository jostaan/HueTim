export function normalizeNfc(value: string): string {
  return value.normalize('NFC');
}

export function stripVietnameseAccents(value: string): string {
  return value
    .normalize('NFC')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
}

export function normalizeForSearch(value: string): string {
  return stripVietnameseAccents(value).toLowerCase().trim();
}

export const viCollator = new Intl.Collator('vi', { sensitivity: 'base' });

export function compareVi(a: string, b: string): number {
  return viCollator.compare(normalizeNfc(a), normalizeNfc(b));
}

export function formatDateVi(input: Date | string | number): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  return `${day}/${month}/${year}`;
}

export function formatTime24Vi(input: Date | string | number): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
