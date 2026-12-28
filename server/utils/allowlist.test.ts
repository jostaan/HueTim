import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAllowlist } from './allowlist.ts';

test('parseAllowlist parses commas, semicolons, whitespace, newlines, uppercase, and duplicates', () => {
  const input =
    '  JOSTAAN@GMAIL.COM, bad-email ; hdsnonnuoc@gmail.com\n\tjostaan@gmail.com  invalid@  HdsNonNuoc@gmail.com ';
  const result = parseAllowlist(input);

  assert.deepEqual(result.emails, ['jostaan@gmail.com', 'hdsnonnuoc@gmail.com']);
  assert.equal(result.invalidCount, 2);
});

test('parseAllowlist handles empty or undefined input', () => {
  assert.deepEqual(parseAllowlist(undefined), { emails: [], invalidCount: 0 });
  assert.deepEqual(parseAllowlist('   '), { emails: [], invalidCount: 0 });
});
