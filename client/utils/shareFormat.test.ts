import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSocialSharePlainText,
  estimateTtsSegmentsCount,
  getGenrePosterTheme,
  markdownToPlainText,
  performSmartShare,
  POSTER_THEMES,
} from './shareFormat.ts';

test('markdownToPlainText removes markdown syntax while keeping paragraph breaks and signature', () => {
  const md = `## Bản tin Trại Hè

**Đội Hải Âu** vừa hoàn thành [kế hoạch trại](https://hdvn.info) với tinh thần *sẵn sàng*.

- Dựng lều chữ A
- Nấu ăn dã ngoại`;

  const plain = markdownToPlainText(md);
  assert.ok(!plain.includes('##'));
  assert.ok(!plain.includes('**'));
  assert.ok(!plain.includes('[kế hoạch trại]'));
  assert.ok(plain.includes('Đội Hải Âu vừa hoàn thành kế hoạch trại với tinh thần sẵn sàng.'));
  assert.ok(plain.includes('\n\n• Dựng lều chữ A\n• Nấu ăn dã ngoại'));

  const withSig = buildSocialSharePlainText('Bản tin Trại Hè', md, {
    penName: 'Trg. Minh Tâm',
    unit: 'Liên đoàn Sóng Xanh',
  });
  assert.ok(withSig.endsWith('— Trg. Minh Tâm (Liên đoàn Sóng Xanh)'));
});

test('POSTER_THEMES enforces dark-on-light and light-on-dark contrast rules across all 7 themes', () => {
  assert.equal(POSTER_THEMES.length, 7);
  for (const theme of POSTER_THEMES) {
    if (theme.isDark) {
      assert.equal(theme.text, '#FFFFFF');
    } else {
      assert.equal(theme.text, '#1F1535');
    }
  }
  const t0 = getGenrePosterTheme('bc1-tin', ['bc1-tin', 'bc2-tuong-thuat-ghi-nhanh']);
  const t1 = getGenrePosterTheme('bc2-tuong-thuat-ghi-nhanh', ['bc1-tin', 'bc2-tuong-thuat-ghi-nhanh']);
  assert.notEqual(t0.bg, t1.bg);
});

test('performSmartShare prefers MP3 file when canShare({files}) is true, else text share, else clipboard fallback', async () => {
  const mp3 = new Uint8Array([0xff, 0xf3, 0x18, 0xc4]);
  let clipboardText = '';

  const resFile = await performSmartShare(
    { title: 'Tập 1', plainText: 'Nội dung tập 1', mp3Bytes: mp3 },
    {
      canShare: (d) => Boolean(d.files && d.files.length > 0),
      share: async () => {},
      writeClipboard: async (t) => {
        clipboardText = t;
      },
    }
  );
  assert.equal(resFile.method, 'web-share-file');
  assert.equal(clipboardText, '');

  const resText = await performSmartShare(
    { title: 'Tập 1', plainText: 'Nội dung tập 1', mp3Bytes: mp3 },
    {
      canShare: () => false,
      share: async () => {},
      writeClipboard: async (t) => {
        clipboardText = t;
      },
    }
  );
  assert.equal(resText.method, 'web-share-text');

  const resFallback = await performSmartShare(
    { title: 'Bài 2', plainText: 'Nội dung bài 2' },
    {
      writeClipboard: async (t) => {
        clipboardText = t;
      },
    }
  );
  assert.equal(resFallback.method, 'clipboard');
  assert.equal(clipboardText, 'Nội dung bài 2');
});

test('estimateTtsSegmentsCount estimates 1 segment <= 900 chars and increments every 3500 chars', () => {
  assert.equal(estimateTtsSegmentsCount(''), 0);
  assert.equal(estimateTtsSegmentsCount('Ngắn gọn.'), 1);
  assert.equal(estimateTtsSegmentsCount('a'.repeat(900)), 1);
  assert.equal(estimateTtsSegmentsCount('a'.repeat(901)), 2);
  assert.equal(estimateTtsSegmentsCount('a'.repeat(4500)), 3);
});
