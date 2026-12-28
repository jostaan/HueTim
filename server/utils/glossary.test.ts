import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDateVi,
  formatTime24Vi,
  normalizeForSearch,
  stripVietnameseAccents,
} from '../../shared/vi.ts';
import { matchGlossary, type GlossaryEntry } from './glossary.ts';

test('stripVietnameseAccents converts đ/Đ to d/D and strips diacritics', () => {
  assert.equal(stripVietnameseAccents('Đội trưởng Điền'), 'Doi truong Dien');
  assert.equal(normalizeForSearch('Hướng đạo Việt Nam'), 'huong dao viet nam');
  assert.equal(normalizeForSearch('Đất trại'), 'dat trai');
});

test('formatDateVi and formatTime24Vi use dd/MM/yyyy and 24-hour format', () => {
  const sample = new Date(2026, 10, 5, 19, 7, 0); // 05/11/2026 19:07
  assert.equal(formatDateVi(sample), '05/11/2026');
  assert.equal(formatTime24Vi(sample), '19:07');
});

test('matchGlossary matches accent-insensitively with đ and caps at 30 items', () => {
  const entries: GlossaryEntry[] = Array.from({ length: 45 }, (_, idx) => ({
    term: `Đội ${idx + 1}`,
    definition: `Định nghĩa số ${idx + 1}`,
    verified: true,
  }));

  const text = Array.from({ length: 45 }, (_, idx) => `doi ${idx + 1}`).join(' ');
  const matches = matchGlossary(text, entries, 30);
  assert.equal(matches.length, 30);

  const exactMatch = matchGlossary('hom nay doi 7 hop mat', entries, 30);
  assert.ok(exactMatch.some((e) => e.term === 'Đội 7'));
});
