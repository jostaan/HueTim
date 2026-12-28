import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeErrorMessage } from './errorLog.ts';
import { isEmbeddedWebView } from '../utils/vi.ts';

test('sanitizeErrorMessage redacts AIza keys and Bearer tokens', () => {
  const msg =
    'Request failed with AIzaSyDummySecretKey1234567890 and Bearer eyJhbGciOiJSUzI1NiJ9.abc.def';
  const clean = sanitizeErrorMessage(msg);
  assert.ok(!clean.includes('AIzaSyDummySecretKey'));
  assert.ok(!clean.includes('eyJhbGciOiJSUzI1NiJ9'));
  assert.match(clean, /\[ĐÃ CHE KHÓA\]/);
  assert.match(clean, /Bearer \[ĐÃ CHE TOKEN\]/);
});

test('isEmbeddedWebView detects Zalo, Facebook, Instagram, Line, WeChat', () => {
  assert.equal(isEmbeddedWebView('Mozilla/5.0 Zalo/24.10.01'), true);
  assert.equal(isEmbeddedWebView('Mozilla/5.0 [FBAN/FBIOS;FBAV/400.0]'), true);
  assert.equal(isEmbeddedWebView('Mozilla/5.0 Instagram 310.0'), true);
  assert.equal(isEmbeddedWebView('Mozilla/5.0 Line/13.20.0'), true);
  assert.equal(isEmbeddedWebView('Mozilla/5.0 MicroMessenger/8.0'), true);
  assert.equal(
    isEmbeddedWebView(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'
    ),
    false
  );
});
