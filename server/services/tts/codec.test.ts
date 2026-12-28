import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodePcm16ToMp3,
  inspectMp3Frames,
  parseWavToPcm16,
} from './codec.ts';

function buildSineWavWithExtraChunks(
  durationSec: number,
  sampleRate = 24_000,
  extraJunkBytes = 18
): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const fmtChunkSize = 16;
  const junkPadded = extraJunkBytes + (extraJunkBytes % 2);
  const totalPayload =
    4 + // WAVE
    8 + fmtChunkSize +
    8 + junkPadded +
    8 + dataSize;

  const buf = Buffer.alloc(8 + totalPayload);
  let pos = 0;

  buf.write('RIFF', pos, 4, 'ascii');
  pos += 4;
  buf.writeUInt32LE(totalPayload, pos);
  pos += 4;
  buf.write('WAVE', pos, 4, 'ascii');
  pos += 4;

  // fmt chunk
  buf.write('fmt ', pos, 4, 'ascii');
  pos += 4;
  buf.writeUInt32LE(fmtChunkSize, pos);
  pos += 4;
  buf.writeUInt16LE(1, pos); // PCM
  buf.writeUInt16LE(1, pos + 2); // Mono
  buf.writeUInt32LE(sampleRate, pos + 4);
  buf.writeUInt32LE(sampleRate * 2, pos + 8);
  buf.writeUInt16LE(2, pos + 12);
  buf.writeUInt16LE(16, pos + 14);
  pos += fmtChunkSize;

  // JUNK chunk before data chunk (proves parser does NOT assume 44-byte offset)
  buf.write('JUNK', pos, 4, 'ascii');
  pos += 4;
  buf.writeUInt32LE(extraJunkBytes, pos);
  pos += 4;
  pos += junkPadded;

  // data chunk
  buf.write('data', pos, 4, 'ascii');
  pos += 4;
  buf.writeUInt32LE(dataSize, pos);
  pos += 4;

  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(
      Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000
    );
    buf.writeInt16LE(sample, pos + i * 2);
  }

  return buf;
}

test('parseWavToPcm16 locates data chunk dynamically even with extra RIFF chunks before data', () => {
  const wav = buildSineWavWithExtraChunks(2, 24_000, 23);
  const parsed = parseWavToPcm16(wav);
  assert.equal(parsed.audioFormat, 1);
  assert.equal(parsed.numChannels, 1);
  assert.equal(parsed.sampleRate, 24_000);
  assert.equal(parsed.bitsPerSample, 16);
  assert.equal(parsed.pcmSamples.length, 48_000);
  assert.equal(parsed.durationMs, 2000);
});

test('encodePcm16ToMp3 encodes MPEG-2 Layer III 24 kHz 48 kbps mono with accurate duration', () => {
  const wav = buildSineWavWithExtraChunks(3, 24_000, 14);
  const parsed = parseWavToPcm16(wav);
  const encoded = encodePcm16ToMp3(parsed.pcmSamples, 24_000, 48);
  const info = inspectMp3Frames(encoded.mp3Buffer);

  assert.equal(info.mpegVersion, 'MPEG-2');
  assert.equal(info.layer, 3);
  assert.equal(info.bitrateKbps, 48);
  assert.equal(info.sampleRateHz, 24_000);
  assert.equal(info.channelMode, 3); // mono
  assert.ok(Math.abs(info.estimatedDurationMs - 3000) <= 150);
});

test('benchmark: encode 3-minute (180s) 24 kHz mono PCM to MP3 CBR 48 kbps', () => {
  const sampleRate = 24_000;
  const durationSec = 180;
  const samples = new Int16Array(sampleRate * durationSec);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 10000);
  }

  const t0 = performance.now();
  const encoded = encodePcm16ToMp3(samples, sampleRate, 48);
  const elapsedMs = performance.now() - t0;
  const info = inspectMp3Frames(encoded.mp3Buffer);

  console.log(
    `[benchmark] 3-min 24kHz MP3 48kbps: ${elapsedMs.toFixed(1)} ms, ${encoded.mp3Buffer.length} bytes (${(
      encoded.mp3Buffer.length /
      3 /
      1024
    ).toFixed(1)} KB/min), dur=${info.estimatedDurationMs} ms`
  );

  assert.equal(info.mpegVersion, 'MPEG-2');
  assert.equal(info.bitrateKbps, 48);
  assert.ok(Math.abs(info.estimatedDurationMs - 180_000) <= 250);
  // 48 kbps = 6,000 bytes/sec * 180s = ~1,080,000 bytes
  assert.ok(encoded.mp3Buffer.length > 1_000_000 && encoded.mp3Buffer.length < 1_150_000);
});
