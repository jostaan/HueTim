import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BGM_TRACKS,
  getBgmTrack,
  getIntroTrack,
  INTRO_TRACKS,
} from './podcastAudioLibrary.ts';
import {
  DEFAULT_MIX_SETTINGS,
  encodeClientPcm16ToMp3,
  encodePcm16ToWavBlob,
  float32ToInt16,
  getIntroTrackAudioConfig,
} from './podcastMixer.ts';

function isValidMp3Header(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // Either starts with ID3 tag or MPEG audio frame sync (0xFF 0xE0)
  const hasId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const hasSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return hasId3 || hasSync;
}

test('podcastAudioLibrary contains all required open-source Intro and BGM tracks', () => {
  // 1. Intro tracks verification (9 entries: 1 none + 3 jingles + 5 ambient)
  assert.equal(INTRO_TRACKS.length, 9);
  const introIds = INTRO_TRACKS.map((t) => t.id);
  assert.ok(introIds.includes('none'));
  assert.ok(introIds.includes('scout-call'));
  assert.ok(introIds.includes('scout-chime'));
  assert.ok(introIds.includes('camp-horn'));
  assert.ok(introIds.includes('campfire-spark'));
  assert.ok(introIds.includes('forest-stream'));
  assert.ok(introIds.includes('pine-rain'));
  assert.ok(introIds.includes('morning-birds'));
  assert.ok(introIds.includes('city-steps'));

  // 2. BGM tracks verification (10 entries: 1 none + 6 music themes + 3 ambient loops)
  assert.equal(BGM_TRACKS.length, 10);
  const bgmIds = BGM_TRACKS.map((t) => t.id);
  assert.ok(bgmIds.includes('none'));
  assert.ok(bgmIds.includes('acoustic-warm'));
  assert.ok(bgmIds.includes('piano-reflective'));
  assert.ok(bgmIds.includes('inspiring-anthem'));
  assert.ok(bgmIds.includes('cheerful-camp'));
  assert.ok(bgmIds.includes('nature-relax'));
  assert.ok(bgmIds.includes('scout-bells'));
  assert.ok(bgmIds.includes('bgm-campfire'));
  assert.ok(bgmIds.includes('bgm-forest-stream'));
  assert.ok(bgmIds.includes('bgm-pine-rain'));
});

test('all open-source Intro and BGM MP3 assets exist on disk, are valid MP3s, and carry attribution', () => {
  const publicDir = path.resolve(process.cwd(), 'public');

  for (const intro of INTRO_TRACKS) {
    if (intro.id === 'none') {
      assert.equal(intro.fileUrl, null);
      continue;
    }
    assert.ok(intro.fileUrl && intro.fileUrl.startsWith('/audio/'));
    assert.ok(intro.durationSec >= 3 && intro.durationSec <= 8);
    assert.ok(intro.sourceCredit.length > 0);
    assert.ok(intro.license.length > 0);

    const diskPath = path.join(publicDir, intro.fileUrl.slice(1));
    assert.ok(fs.existsSync(diskPath), `Missing static audio file: ${diskPath}`);
    const bytes = fs.readFileSync(diskPath);
    assert.ok(bytes.byteLength > 10_000, `Audio file too small: ${diskPath}`);
    assert.ok(isValidMp3Header(bytes), `Invalid MP3 header in ${diskPath}`);
  }

  for (const bgm of BGM_TRACKS) {
    if (bgm.id === 'none') {
      assert.equal(bgm.fileUrl, null);
      continue;
    }
    assert.ok(bgm.fileUrl && bgm.fileUrl.startsWith('/audio/'));
    assert.ok(bgm.loopDurationSec >= 15 && bgm.loopDurationSec <= 25);
    assert.ok(bgm.sourceCredit.length > 0);
    assert.ok(bgm.license.length > 0);

    const diskPath = path.join(publicDir, bgm.fileUrl.slice(1));
    assert.ok(fs.existsSync(diskPath), `Missing static audio file: ${diskPath}`);
    const bytes = fs.readFileSync(diskPath);
    assert.ok(bytes.byteLength > 50_000, `BGM file too small: ${diskPath}`);
    assert.ok(isValidMp3Header(bytes), `Invalid MP3 header in ${diskPath}`);
  }
});

test('getIntroTrackAudioConfig resolves static URL and duration or null for none', () => {
  assert.equal(getIntroTrackAudioConfig('none'), null);
  const scoutCall = getIntroTrackAudioConfig('scout-call');
  assert.deepEqual(scoutCall, {
    url: '/audio/intro-scout-call.mp3',
    durationMs: 5700,
  });
  assert.equal(getIntroTrack('scout-call').id, 'scout-call');
  assert.equal(getBgmTrack('acoustic-warm').id, 'acoustic-warm');
});

test('float32ToInt16 converts and clamps audio cleanly', () => {
  const input = new Float32Array([-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5]);
  const out = float32ToInt16(input);

  assert.equal(out.length, input.length);
  assert.equal(out[0], -32768);
  assert.equal(out[1], -32768);
  assert.equal(out[3], 0);
  assert.equal(out[5], 32767);
  assert.equal(out[6], 32767);
});

test('encodePcm16ToWavBlob creates valid RIFF WAV container', async () => {
  const sampleRate = 24000;
  const pcm = new Int16Array(sampleRate * 2);
  for (let i = 0; i < pcm.length; i += 1) {
    pcm[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 16000);
  }

  const blob = encodePcm16ToWavBlob(pcm, sampleRate);
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 44 + pcm.length * 2);

  const arrayBuf = await blob.arrayBuffer();
  const view = new DataView(arrayBuf);

  assert.equal(view.getUint32(0, false), 0x52494646); // 'RIFF'
  assert.equal(view.getUint32(4, true), 36 + pcm.length * 2);
  assert.equal(view.getUint32(8, false), 0x57415645); // 'WAVE'
  assert.equal(view.getUint32(12, false), 0x666d7420); // 'fmt '
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), sampleRate);
  assert.equal(view.getUint32(28, true), sampleRate * 2);
  assert.equal(view.getUint32(36, false), 0x64617461); // 'data'
  assert.equal(view.getUint32(40, true), pcm.length * 2);
});

test('encodeClientPcm16ToMp3 compresses 16-bit PCM to valid MPEG audio frames', () => {
  const sampleRate = 24000;
  const pcm = new Int16Array(sampleRate * 3);
  for (let i = 0; i < pcm.length; i += 1) {
    pcm[i] = Math.round(Math.sin((2 * Math.PI * 523 * i) / sampleRate) * 12000);
  }

  const mp3Bytes = encodeClientPcm16ToMp3(pcm, sampleRate, 48);
  assert.ok(mp3Bytes instanceof Uint8Array);
  assert.ok(mp3Bytes.byteLength > 1000);
  assert.equal(mp3Bytes[0], 0xff);
  assert.equal(mp3Bytes[1] & 0xe0, 0xe0);

  const expectedBytes = (48000 / 8) * 3;
  assert.ok(Math.abs(mp3Bytes.byteLength - expectedBytes) < 3000);
});

test('DEFAULT_MIX_SETTINGS has expected initial defaults', () => {
  assert.equal(DEFAULT_MIX_SETTINGS.introId, 'scout-call');
  assert.equal(DEFAULT_MIX_SETTINGS.bgmId, 'none');
  assert.equal(DEFAULT_MIX_SETTINGS.voiceVolume, 1.0);
  assert.equal(DEFAULT_MIX_SETTINGS.bgmVolume, 0.25);
});
