const TARGET_SAMPLE_RATE = 24000;
const SILENCE_RMS_THRESHOLD = Math.pow(10, -40 / 20);
const TARGET_RMS_LEVEL = Math.pow(10, -20 / 20);
const MAX_GAIN_LINEAR = Math.pow(10, 12 / 20);
const PEAK_CEILING_LINEAR = Math.pow(10, -3 / 20);
const MIN_DURATION_SEC = 0.8;
const MAX_DURATION_SEC = 15.0;
const CROP_SEARCH_START_SEC = 6.0;
const LEADING_PAD_MS = 60;
const TRAILING_PAD_MS = 180;
const FRAME_MS = 20;

export interface ConditionedReferenceAudio {
  wavBuffer: ArrayBuffer;
  wavBase64: string;
  blobUrl: string;
  sampleRate: number;
  durationSec: number;
  originalDurationSec: number;
  trimmedLeadingSec: number;
  trimmedTrailingSec: number;
  gainDb: number;
  peakLinear: number;
  waveformPeaks: number[];
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function encodeFloat32ToWav16BitMono(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, Math.max(-32768, Math.min(32767, int16)), true);
    offset += 2;
  }
  return out;
}

function parseRiffWavArrayBuffer(buffer: ArrayBuffer): { samples: Float32Array; sampleRate: number } | null {
  if (buffer.byteLength < 44) return null;
  const view = new DataView(buffer);
  const tag = (off: number) =>
    String.fromCharCode(
      view.getUint8(off),
      view.getUint8(off + 1),
      view.getUint8(off + 2),
      view.getUint8(off + 3)
    );
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = Math.min(buffer.byteLength, start + size);
    if (id === 'fmt ' && size >= 16 && start + 16 <= buffer.byteLength) {
      audioFormat = view.getUint16(start, true);
      numChannels = view.getUint16(start + 2, true);
      sampleRate = view.getUint32(start + 4, true);
      bitsPerSample = view.getUint16(start + 14, true);
      if (audioFormat === 0xfffe && size >= 40 && start + 40 <= buffer.byteLength) {
        audioFormat = view.getUint16(start + 24, true);
      }
    } else if (id === 'data') {
      dataOffset = start;
      dataSize = end - start;
      break;
    }
    offset = start + size + (size % 2);
  }

  if (dataOffset < 0 || dataSize <= 0 || numChannels <= 0 || sampleRate <= 0 || bitsPerSample <= 0) {
    return null;
  }
  const bytesPerSample = Math.floor(bitsPerSample / 8);
  const frameStride = bytesPerSample * numChannels;
  if (frameStride <= 0) return null;
  const frames = Math.floor(dataSize / frameStride);
  const mono = new Float32Array(frames);

  for (let i = 0; i < frames; i++) {
    let sum = 0;
    const base = dataOffset + i * frameStride;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = base + ch * bytesPerSample;
      let v = 0;
      if (audioFormat === 1) {
        if (bitsPerSample === 16) v = view.getInt16(pos, true) / 32768;
        else if (bitsPerSample === 24) {
          let raw = view.getUint8(pos) | (view.getUint8(pos + 1) << 8) | (view.getUint8(pos + 2) << 16);
          if (raw & 0x800000) raw |= ~0xffffff;
          v = raw / 8388608;
        } else if (bitsPerSample === 32) v = view.getInt32(pos, true) / 2147483648;
        else if (bitsPerSample === 8) v = (view.getUint8(pos) - 128) / 128;
      } else if (audioFormat === 3) {
        if (bitsPerSample === 32) v = view.getFloat32(pos, true);
        else if (bitsPerSample === 64) v = view.getFloat64(pos, true);
      } else {
        return null;
      }
      sum += Number.isFinite(v) ? v : 0;
    }
    mono[i] = Math.max(-1, Math.min(1, sum / numChannels));
  }
  return { samples: mono, sampleRate };
}

function resampleLinear(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) return new Float32Array(samples);
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  const last = samples.length - 1;
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[Math.min(idx, last)];
    const b = samples[Math.min(idx + 1, last)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function detectPcmSampleRate(fileName?: string, mimeType?: string): number | null {
  const combined = `${fileName || ''} ${mimeType || ''}`.toLowerCase();
  const match = combined.match(/pcm[_-]?(\d{4,6})/);
  if (match) return Number.parseInt(match[1], 10);
  if (combined.includes('.pcm') || combined.includes('audio/pcm') || combined.includes('audio/l16')) {
    return 44100;
  }
  return null;
}

function decodeRawPcm(buffer: ArrayBuffer, sampleRate: number): { samples: Float32Array; sampleRate: number } {
  const view = new DataView(buffer);
  const len = Math.floor(buffer.byteLength / 2);
  const samples = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return { samples, sampleRate };
}

function computeFrameRms(samples: Float32Array, start: number, len: number): number {
  const end = Math.min(samples.length, start + len);
  if (end <= start) return 0;
  let sumSq = 0;
  for (let i = start; i < end; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / (end - start));
}

function computeWaveformPeaks(samples: Float32Array, bins = 64): number[] {
  if (samples.length === 0) return [];
  const count = Math.min(bins, samples.length);
  const step = samples.length / count;
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const s = Math.floor(i * step);
    const e = Math.min(samples.length, Math.max(s + 1, Math.floor((i + 1) * step)));
    let maxAbs = 0;
    for (let j = s; j < e; j++) {
      const a = Math.abs(samples[j]);
      if (a > maxAbs) maxAbs = a;
    }
    peaks.push(Number(maxAbs.toFixed(4)));
  }
  return peaks;
}

async function decodeToTargetMonoFloat32(
  arrayBuffer: ArrayBuffer,
  opts: { fileName?: string; mimeType?: string } = {}
): Promise<{ samples: Float32Array; originalDurationSec: number }> {
  const wavParsed = parseRiffWavArrayBuffer(arrayBuffer);
  if (wavParsed) {
    return {
      samples: resampleLinear(wavParsed.samples, wavParsed.sampleRate, TARGET_SAMPLE_RATE),
      originalDurationSec: wavParsed.samples.length / wavParsed.sampleRate,
    };
  }

  const pcmRate = detectPcmSampleRate(opts.fileName, opts.mimeType);
  if (pcmRate) {
    const raw = decodeRawPcm(arrayBuffer, pcmRate);
    return {
      samples: resampleLinear(raw.samples, raw.sampleRate, TARGET_SAMPLE_RATE),
      originalDurationSec: raw.samples.length / raw.sampleRate,
    };
  }

  const win = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
  const AudioCtxCtor = (win?.AudioContext || win?.webkitAudioContext) as (new () => AudioContext) | undefined;
  if (!AudioCtxCtor) {
    throw new Error('압축 음성을 해독할 오디오 기능이 없습니다. WAV 또는 PCM 파일을 선택해 주세요.');
  }

  const ctx = new AudioCtxCtor();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const originalDurationSec = decoded.duration;
    const targetFrames = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));

    const OfflineCtxCtor = (win?.OfflineAudioContext || win?.webkitOfflineAudioContext) as
      | (new (channels: number, length: number, sampleRate: number) => OfflineAudioContext)
      | undefined;

    if (OfflineCtxCtor) {
      const offline = new OfflineCtxCtor(1, targetFrames, TARGET_SAMPLE_RATE);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();
      return {
        samples: new Float32Array(rendered.getChannelData(0)),
        originalDurationSec,
      };
    }

    const chCount = decoded.numberOfChannels;
    const mono = new Float32Array(decoded.length);
    for (let ch = 0; ch < chCount; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        mono[i] += data[i] / chCount;
      }
    }
    return {
      samples: resampleLinear(mono, decoded.sampleRate, TARGET_SAMPLE_RATE),
      originalDurationSec,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function conditionAudioArrayBuffer(
  buffer: ArrayBuffer,
  opts: { fileName?: string; mimeType?: string; trimStartSec?: number; trimEndSec?: number } = {}
): Promise<ConditionedReferenceAudio> {
  const decoded = await decodeToTargetMonoFloat32(buffer, opts);
  const sr = TARGET_SAMPLE_RATE;
  let samples = decoded.samples;

  const hasStart = typeof opts.trimStartSec === 'number' && Number.isFinite(opts.trimStartSec) && opts.trimStartSec > 0;
  const hasEnd = typeof opts.trimEndSec === 'number' && Number.isFinite(opts.trimEndSec) && opts.trimEndSec > 0;
  if (hasStart || hasEnd) {
    const sIdx = hasStart ? Math.max(0, Math.min(samples.length, Math.round(opts.trimStartSec! * sr))) : 0;
    const eIdx = hasEnd ? Math.max(sIdx, Math.min(samples.length, Math.round(opts.trimEndSec! * sr))) : samples.length;
    samples = samples.subarray(sIdx, eIdx);
  }

  const frameLen = Math.round((sr * FRAME_MS) / 1000);
  const frameCount = Math.ceil(samples.length / frameLen);
  let firstActive = -1;
  let lastActive = -1;
  for (let f = 0; f < frameCount; f++) {
    if (computeFrameRms(samples, f * frameLen, frameLen) >= SILENCE_RMS_THRESHOLD) {
      if (firstActive < 0) firstActive = f;
      lastActive = f;
    }
  }

  let trimmedLeadingSec = 0;
  let trimmedTrailingSec = 0;
  let active: Float32Array;
  if (firstActive >= 0 && lastActive >= firstActive) {
    const startSample = firstActive * frameLen;
    const endSample = Math.min(samples.length, (lastActive + 1) * frameLen);
    trimmedLeadingSec = startSample / sr;
    trimmedTrailingSec = (samples.length - endSample) / sr;
    active = new Float32Array(samples.subarray(startSample, endSample));
  } else {
    active = new Float32Array(samples);
  }

  const leadPad = Math.round((sr * LEADING_PAD_MS) / 1000);
  const trailPad = Math.round((sr * TRAILING_PAD_MS) / 1000);
  const maxTotalSamples = Math.round(MAX_DURATION_SEC * sr);
  const maxActiveSamples = maxTotalSamples - leadPad - trailPad;

  const conditionedSec = (active.length + leadPad + trailPad) / sr;
  if (conditionedSec < MIN_DURATION_SEC || active.length / sr < 0.55) {
    throw new Error('참고 음성이 너무 짧습니다. 1초 이상의 또렷한 한국어 발화를 선택해 주세요.');
  }

  const isManualTrim = hasStart || hasEnd;
  if (active.length > maxActiveSamples) {
    let bestCut = maxActiveSamples;
    if (!isManualTrim) {
      const minSearchStart = Math.max(
        Math.round(CROP_SEARCH_START_SEC * sr) - leadPad,
        maxActiveSamples - Math.round(3.0 * sr)
      );
      const searchStart = Math.min(Math.max(0, minSearchStart), maxActiveSamples);
      let minRms = Number.POSITIVE_INFINITY;
      for (let pos = searchStart; pos + frameLen <= maxActiveSamples; pos += frameLen) {
        const rms = computeFrameRms(active, pos, frameLen);
        if (rms < minRms) {
          minRms = rms;
          bestCut = pos + Math.floor(frameLen / 2);
        }
      }
    }
    active = new Float32Array(active.subarray(0, Math.min(bestCut, maxActiveSamples)));
    const fadeLen = Math.min(active.length, Math.round(sr * 0.015));
    for (let i = 0; i < fadeLen; i++) {
      active[active.length - fadeLen + i] *= (fadeLen - 1 - i) / Math.max(1, fadeLen);
    }
  }

  const edgeFade = Math.min(Math.floor(active.length / 4), Math.round(sr * 0.005));
  for (let i = 0; i < edgeFade; i++) {
    const f = i / Math.max(1, edgeFade);
    active[i] *= f;
    active[active.length - 1 - i] *= f;
  }

  const padded = new Float32Array(leadPad + active.length + trailPad);
  padded.set(active, leadPad);

  let activeSumSq = 0;
  let activeCount = 0;
  let peak = 0;
  for (let i = 0; i < padded.length; i++) {
    const a = Math.abs(padded[i]);
    if (a > peak) peak = a;
  }
  const activeFrames = Math.ceil(active.length / frameLen);
  for (let f = 0; f < activeFrames; f++) {
    const s = f * frameLen;
    const e = Math.min(active.length, s + frameLen);
    if (computeFrameRms(active, s, e - s) >= SILENCE_RMS_THRESHOLD) {
      for (let i = s; i < e; i++) activeSumSq += active[i] * active[i];
      activeCount += e - s;
    }
  }
  const effRms = activeCount > 0 ? Math.sqrt(activeSumSq / activeCount) : computeFrameRms(active, 0, active.length);

  let gain = effRms > 1e-6 ? Math.min(MAX_GAIN_LINEAR, TARGET_RMS_LEVEL / effRms) : 1;
  if (peak > 1e-6 && peak * gain > PEAK_CEILING_LINEAR) {
    gain = PEAK_CEILING_LINEAR / peak;
  }

  let peakAfter = 0;
  for (let i = 0; i < padded.length; i++) {
    const v = Math.max(-1, Math.min(1, padded[i] * gain));
    padded[i] = v;
    const a = Math.abs(v);
    if (a > peakAfter) peakAfter = a;
  }

  const wavBuffer = encodeFloat32ToWav16BitMono(padded, sr);
  const wavBase64 = arrayBufferToBase64(wavBuffer);
  const blobUrl = URL.createObjectURL(new Blob([wavBuffer], { type: 'audio/wav' }));

  return {
    wavBuffer,
    wavBase64,
    blobUrl,
    sampleRate: sr,
    durationSec: Number((padded.length / sr).toFixed(3)),
    originalDurationSec: Number(decoded.originalDurationSec.toFixed(3)),
    trimmedLeadingSec: Number(trimmedLeadingSec.toFixed(3)),
    trimmedTrailingSec: Number(trimmedTrailingSec.toFixed(3)),
    gainDb: Number((gain > 0 ? 20 * Math.log10(gain) : 0).toFixed(2)),
    peakLinear: Number(peakAfter.toFixed(4)),
    waveformPeaks: computeWaveformPeaks(padded, 64),
  };
}
