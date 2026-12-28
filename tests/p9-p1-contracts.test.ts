import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  COOLDOWN_429_MS,
  COOLDOWN_5XX_MS,
  ENABLE_GROUNDING,
  MAX_ATTEMPTS_PER_REQUEST,
  MAX_OUTPUT_TOKENS,
  MAX_PERSONAL_KEYS,
  MAX_TOTAL_MS,
  REQUIRED_GEMINI_MODELS,
  RETRY,
  TEXT_CHAIN,
  TTS_CHAIN,
} from '../server/config/ai.ts';
import { STATIC_IDEAS } from '../server/data/ideas.ts';
import { parseAllowlist } from '../server/utils/allowlist.ts';
import { matchGlossary } from '../server/utils/glossary.ts';
import {
  buildCandidateList,
  classifyGeminiError,
  ResilienceState,
  runWithTextResilience,
} from '../server/utils/resilience.ts';
import {
  compareVi,
  formatDateVi,
  formatTime24Vi,
  normalizeForSearch,
  normalizeNfc,
} from '../shared/vi.ts';

test('P9-B: AI contract constants match P1 and Text/TTS services stay decoupled', () => {
  assert.deepEqual(
    TEXT_CHAIN.map((m) => m.model),
    [
      'gemini-helium',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
    ]
  );
  assert.equal(TEXT_CHAIN[0].thinkingLevel, 'MEDIUM');
  assert.equal(TEXT_CHAIN[1].thinkingLevel, 'MEDIUM');
  assert.equal(TEXT_CHAIN[2].thinkingLevel, undefined);
  assert.equal(TEXT_CHAIN[3].thinkingLevel, undefined);
  assert.equal(TEXT_CHAIN[4].thinkingLevel, undefined);

  assert.deepEqual(
    [...TTS_CHAIN],
    ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
  );
  assert.equal(
    TTS_CHAIN.some((m) => m.includes('hydrogen')),
    false
  );
  assert.equal(ENABLE_GROUNDING, false);
  assert.equal(MAX_PERSONAL_KEYS, 5);
  assert.equal(MAX_ATTEMPTS_PER_REQUEST, 12);
  assert.equal(MAX_TOTAL_MS, 90_000);
  assert.equal(COOLDOWN_5XX_MS, 120_000);
  assert.equal(COOLDOWN_429_MS, 3_600_000);
  assert.equal(RETRY.maxRetries, 2);
  assert.ok(MAX_OUTPUT_TOKENS.outline >= 1024);
  assert.ok(MAX_OUTPUT_TOKENS.draft >= 1024);
  assert.ok(MAX_OUTPUT_TOKENS.suggest >= 1024);
  assert.ok(MAX_OUTPUT_TOKENS.recommend >= 1024);
  assert.equal(REQUIRED_GEMINI_MODELS.includes('gemini-helium'), true);
  assert.equal(REQUIRED_GEMINI_MODELS.includes('gemini-4-hydrogen'), true);
  assert.equal(REQUIRED_GEMINI_MODELS.includes('gemini-3.8-flash-tts'), true);

  const ttsFiles = fs
    .readdirSync('server/services/tts')
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  for (const file of ttsFiles) {
    const content = fs.readFileSync(`server/services/tts/${file}`, 'utf8');
    assert.equal(
      content.includes('services/text') || content.includes('/text/'),
      false,
      `${file} must not import text services`
    );
  }

  const textFiles = fs
    .readdirSync('server/services/text')
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  for (const file of textFiles) {
    const content = fs.readFileSync(`server/services/text/${file}`, 'utf8');
    assert.equal(
      content.includes('services/tts') || content.includes('/tts/'),
      false,
      `${file} must not import tts services`
    );
  }
});

test('P9-B: ALLOW_SYSTEM_KEY_FALLBACK toggle & candidate matrix order', () => {
  const withSys = buildCandidateList({
    personalKeys: ['AIzaPers111111111111', 'AIzaPers222222222222'],
    allowSystemFallback: true,
    systemKey: 'AIzaSys999999999999',
  });
  assert.equal(withSys[0].keySlot, 1);
  assert.equal(withSys[0].model, 'gemini-helium');
  assert.equal(withSys[1].keySlot, 2);
  assert.equal(withSys[1].model, 'gemini-helium');
  assert.equal(withSys.some((c) => c.isSystem), true);
  assert.equal(withSys[TEXT_CHAIN.length * 2].isSystem, true);

  const withoutSys = buildCandidateList({
    personalKeys: ['AIzaPers111111111111'],
    allowSystemFallback: false,
    systemKey: 'AIzaSys999999999999',
  });
  assert.equal(withoutSys.some((c) => c.isSystem), false);
  assert.equal(withoutSys.length, TEXT_CHAIN.length);
});

test('P9-B: Error policy handles 401/403 invalid key, 429 1h cooldown, 503 retries+2m cooldown, 400 non-fallback, mid-stream cut', async () => {
  assert.equal(classifyGeminiError(new Error('401 API_KEY_INVALID')).kind, 'key_invalid');
  assert.equal(classifyGeminiError(new Error('429 RESOURCE_EXHAUSTED')).kind, 'quota');
  assert.equal(classifyGeminiError(new Error('404 NOT_FOUND')).kind, 'model_unavailable');
  assert.equal(classifyGeminiError(new Error('503 Service Unavailable')).kind, 'transient');
  assert.equal(classifyGeminiError(new Error('400 INVALID_ARGUMENT')).kind, 'request');

  let now = 1_000_000;
  let attempts = 0;
  const state1 = new ResilienceState();
  const r400 = await runWithTextResilience({
    personalKeys: ['AIzaPers111111111111'],
    allowSystemFallback: true,
    systemKey: 'AIzaSys999999999999',
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state: state1,
    now: () => now,
    sleep: async () => {},
    streamFn: async function* () {
      attempts += 1;
      throw new Error('400 INVALID_ARGUMENT bad prompt');
    },
    onChunk: () => {},
  });
  assert.equal(r400.ok, false);
  assert.equal(attempts, 1);

  const delays: number[] = [];
  const state2 = new ResilienceState();
  const r503 = await runWithTextResilience({
    personalKeys: ['AIzaPers111111111111', 'AIzaPers222222222222'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state: state2,
    now: () => now,
    sleep: async (ms) => {
      delays.push(ms);
      now += ms;
    },
    streamFn: async function* ({ candidate }) {
      if (candidate.keySlot === 1 && candidate.model === 'gemini-helium') {
        throw new Error('503 Service Unavailable');
      }
      yield 'Thành công sau chuyển khóa.';
    },
    onChunk: () => {},
  });
  assert.equal(r503.ok, true);
  assert.equal(delays.length, 2);
  assert.ok(delays[0] >= 900 && delays[0] <= 1500);
  assert.ok(delays[1] >= 1900 && delays[1] <= 3100);
  assert.equal(
    state2.isOnCooldown(
      buildCandidateList({
        personalKeys: ['AIzaPers111111111111'],
        allowSystemFallback: false,
      })[0].cooldownId,
      'gemini-helium',
      now
    ),
    true
  );

  const received: string[] = [];
  let streamCalls = 0;
  const rCut = await runWithTextResilience({
    personalKeys: ['AIzaPers111111111111'],
    allowSystemFallback: true,
    systemKey: 'AIzaSys999999999999',
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state: new ResilienceState(),
    sleep: async () => {},
    streamFn: async function* () {
      streamCalls += 1;
      yield 'Đoạn mở đầu đã hiển thị. ';
      throw new Error('socket hang up mid-stream');
    },
    onChunk: (chunk) => received.push(chunk),
  });
  assert.equal(rCut.ok, false);
  assert.equal(streamCalls, 1);
  assert.equal(received.join(''), 'Đoạn mở đầu đã hiển thị. ');
  if (!rCut.ok) {
    assert.equal(rCut.partialTextEmitted, true);
  }
});

test('P9-B: Vietnamese utilities, allowlist multi-separators, glossary 30-cap, and 70-80 unique static ideas', () => {
  assert.deepEqual(
    parseAllowlist('A@Example.com, b@example.com;\nc@example.com\nA@example.com').emails,
    ['a@example.com', 'b@example.com', 'c@example.com']
  );

  const nfd = 'Hướng Đạo Việt Nam'.normalize('NFD');
  assert.equal(normalizeNfc(nfd), 'Hướng Đạo Việt Nam'.normalize('NFC'));
  assert.equal(normalizeForSearch('Đoàn Sinh Ấu Nhi'), 'doan sinh au nhi');
  assert.equal(normalizeForSearch('Đường Dây Nút Dây'), 'duong day nut day');

  const sorted = ['Đào', 'Dũng', 'An', 'Ánh'].sort(compareVi);
  assert.deepEqual(sorted, ['An', 'Ánh', 'Dũng', 'Đào']);

  const dt = new Date(2026, 4, 9, 14, 5, 0);
  assert.equal(formatDateVi(dt), '09/05/2026');
  assert.equal(formatTime24Vi(dt), '14:05');

  const fakeGlossary = Array.from({ length: 50 }, (_, idx) => ({
    term: `Kỹ năng ${idx + 1}`,
    definition: `Định nghĩa ${idx + 1}`,
    verified: true,
  }));
  const matched = matchGlossary(
    Array.from({ length: 45 }, (_, idx) => `kỹ năng ${idx + 1}`).join(' '),
    fakeGlossary,
    30
  );
  assert.equal(matched.length, 30);

  assert.ok(STATIC_IDEAS.length >= 70 && STATIC_IDEAS.length <= 80);
  const titleKeys = new Set(STATIC_IDEAS.map((i) => normalizeForSearch(i.title)));
  assert.equal(titleKeys.size, STATIC_IDEAS.length);
});
