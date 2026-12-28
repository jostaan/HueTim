import lamejs from '@breezystack/lamejs';
import { AUDIO_MP3_KBPS, AUDIO_SAMPLE_RATE } from '../../config/ai.ts';

export interface ParsedWavAudio {
  audioFormat: number;
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
  pcmData: Buffer;
  pcmSamples: Int16Array;
  durationMs: number;
}

export function parseWavToPcm16(wavBuffer: Buffer): ParsedWavAudio {
  if (wavBuffer.length < 12) {
    throw new Error('Dữ liệu âm thanh WAV quá ngắn hoặc bị hỏng.');
  }

  const riff = wavBuffer.toString('ascii', 0, 4);
  const wave = wavBuffer.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Định dạng âm thanh không phải tệp WAV RIFF hợp lệ.');
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const payloadOffset = offset + 8;

    if (payloadOffset + chunkSize > wavBuffer.length) {
      if (chunkId === 'data' && payloadOffset < wavBuffer.length) {
        dataOffset = payloadOffset;
        dataSize = wavBuffer.length - payloadOffset;
      }
      break;
    }

    if (chunkId === 'fmt ' && chunkSize >= 16) {
      audioFormat = wavBuffer.readUInt16LE(payloadOffset);
      numChannels = wavBuffer.readUInt16LE(payloadOffset + 2);
      sampleRate = wavBuffer.readUInt32LE(payloadOffset + 4);
      bitsPerSample = wavBuffer.readUInt16LE(payloadOffset + 14);
    } else if (chunkId === 'data') {
      dataOffset = payloadOffset;
      dataSize = chunkSize;
      break;
    }

    // RIFF chunks are padded to even byte boundaries
    const paddedSize = chunkSize + (chunkSize % 2);
    offset = payloadOffset + paddedSize;
  }

  if (dataOffset < 0 || dataSize <= 0) {
    throw new Error('Không tìm thấy chunk data trong tệp WAV.');
  }
  if (audioFormat !== 1 || bitsPerSample !== 16 || numChannels < 1 || sampleRate <= 0) {
    throw new Error(
      `Định dạng WAV không được hỗ trợ (format=${audioFormat}, bits=${bitsPerSample}, ch=${numChannels}, rate=${sampleRate}).`
    );
  }

  const alignedSize = dataSize - (dataSize % 2);
  const pcmData = wavBuffer.subarray(dataOffset, dataOffset + alignedSize);
  const sampleCount = alignedSize / 2;
  const pcmSamples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    pcmSamples[i] = pcmData.readInt16LE(i * 2);
  }

  const durationMs = Math.round(
    (sampleCount / (sampleRate * numChannels)) * 1000
  );

  return {
    audioFormat,
    numChannels,
    sampleRate,
    bitsPerSample,
    pcmData,
    pcmSamples,
    durationMs,
  };
}

export function pcmBytesToInt16(rawPcm: Buffer): Int16Array {
  const aligned = rawPcm.length - (rawPcm.length % 2);
  const out = new Int16Array(aligned / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = rawPcm.readInt16LE(i * 2);
  }
  return out;
}

export function encodePcm16ToMp3(
  pcmSamples: Int16Array,
  sampleRate = AUDIO_SAMPLE_RATE,
  kbps = AUDIO_MP3_KBPS
): { mp3Buffer: Buffer; durationMs: number } {
  const encoder = new lamejs.Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152;
  const chunks: Buffer[] = [];

  for (let i = 0; i < pcmSamples.length; i += blockSize) {
    const slice = pcmSamples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      chunks.push(Buffer.from(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(Buffer.from(flushed));
  }

  const mp3Buffer = Buffer.concat(chunks);
  const durationMs = Math.round((pcmSamples.length / sampleRate) * 1000);
  return { mp3Buffer, durationMs };
}

export interface Mp3HeaderInfo {
  frameOffset: number;
  mpegVersion: 'MPEG-1' | 'MPEG-2' | 'MPEG-2.5';
  layer: number;
  bitrateKbps: number;
  sampleRateHz: number;
  channelMode: number;
  estimatedDurationMs: number;
}

const MPEG1_L3_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const MPEG2_L3_BITRATES = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];
const MPEG1_SAMPLE_RATES = [44100, 48000, 32000, 0];
const MPEG2_SAMPLE_RATES = [22050, 24000, 16000, 0];
const MPEG25_SAMPLE_RATES = [11025, 12000, 8000, 0];

export function inspectMp3Frames(mp3Buffer: Buffer): Mp3HeaderInfo {
  let pos = 0;
  // Skip optional ID3v2 header
  if (
    mp3Buffer.length >= 10 &&
    mp3Buffer.toString('ascii', 0, 3) === 'ID3'
  ) {
    const tagSize =
      ((mp3Buffer[6] & 0x7f) << 21) |
      ((mp3Buffer[7] & 0x7f) << 14) |
      ((mp3Buffer[8] & 0x7f) << 7) |
      (mp3Buffer[9] & 0x7f);
    pos = 10 + tagSize;
  }

  let firstFrame: Omit<Mp3HeaderInfo, 'estimatedDurationMs'> | null = null;
  let totalSamples = 0;
  let firstSampleRate = 0;

  while (pos + 4 <= mp3Buffer.length) {
    if (mp3Buffer[pos] !== 0xff || (mp3Buffer[pos + 1] & 0xe0) !== 0xe0) {
      pos += 1;
      continue;
    }

    const b1 = mp3Buffer[pos + 1];
    const b2 = mp3Buffer[pos + 2];
    const b3 = mp3Buffer[pos + 3];

    const versionBits = (b1 >> 3) & 0x03;
    const layerBits = (b1 >> 1) & 0x03;
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleRateIdx = (b2 >> 2) & 0x03;
    const paddingBit = (b2 >> 1) & 0x01;
    const channelMode = (b3 >> 6) & 0x03;

    if (
      versionBits === 1 ||
      layerBits !== 1 ||
      bitrateIdx === 0 ||
      bitrateIdx === 15 ||
      sampleRateIdx === 3
    ) {
      pos += 1;
      continue;
    }

    const mpegVersion =
      versionBits === 3
        ? 'MPEG-1'
        : versionBits === 2
          ? 'MPEG-2'
          : 'MPEG-2.5';
    const bitrateKbps =
      versionBits === 3
        ? MPEG1_L3_BITRATES[bitrateIdx]
        : MPEG2_L3_BITRATES[bitrateIdx];
    const sampleRateHz =
      versionBits === 3
        ? MPEG1_SAMPLE_RATES[sampleRateIdx]
        : versionBits === 2
          ? MPEG2_SAMPLE_RATES[sampleRateIdx]
          : MPEG25_SAMPLE_RATES[sampleRateIdx];

    if (!bitrateKbps || !sampleRateHz) {
      pos += 1;
      continue;
    }

    const samplesPerFrame = versionBits === 3 ? 1152 : 576;
    const frameLength =
      Math.floor(
        ((samplesPerFrame / 8) * (bitrateKbps * 1000)) / sampleRateHz
      ) + paddingBit;

    if (frameLength <= 4 || pos + frameLength > mp3Buffer.length) {
      break;
    }

    if (!firstFrame) {
      firstFrame = {
        frameOffset: pos,
        mpegVersion,
        layer: 3,
        bitrateKbps,
        sampleRateHz,
        channelMode,
      };
      firstSampleRate = sampleRateHz;
    }

    totalSamples += samplesPerFrame;
    pos += frameLength;
  }

  if (!firstFrame || firstSampleRate <= 0) {
    throw new Error('Không tìm thấy khung MP3 hợp lệ.');
  }

  return {
    ...firstFrame,
    estimatedDurationMs: Math.round((totalSamples / firstSampleRate) * 1000),
  };
}
