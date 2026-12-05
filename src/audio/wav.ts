export type BitDepth = 16 | 24 | 32;

/**
 * Encode channel data as a RIFF/WAVE file.
 * 16/24-bit are integer PCM (format 1); 32-bit is IEEE float (format 3).
 */
export function encodeWav(channels: Float32Array[], sampleRate: number, bitDepth: BitDepth): Uint8Array {
  const numCh = channels.length;
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = frames * blockAlign;
  const isFloat = bitDepth === 32;
  const buf = new ArrayBuffer(44 + dataSize);
  const dv = new DataView(buf);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  dv.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, isFloat ? 3 : 1, true);
  dv.setUint16(22, numCh, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * blockAlign, true);
  dv.setUint16(32, blockAlign, true);
  dv.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  dv.setUint32(40, dataSize, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      let x = channels[c][i];
      if (!Number.isFinite(x)) x = 0;
      if (isFloat) {
        dv.setFloat32(o, x, true);
      } else {
        x = Math.max(-1, Math.min(1, x));
        if (bitDepth === 16) {
          dv.setInt16(o, x < 0 ? Math.round(x * 0x8000) : Math.round(x * 0x7fff), true);
        } else {
          const v = x < 0 ? Math.round(x * 0x800000) : Math.round(x * 0x7fffff);
          dv.setUint8(o, v & 0xff);
          dv.setUint8(o + 1, (v >> 8) & 0xff);
          dv.setUint8(o + 2, (v >> 16) & 0xff);
        }
      }
      o += bytesPerSample;
    }
  }
  return new Uint8Array(buf);
}

/** Scale so the loudest sample sits at `ceilingDb` (only ever turns down, or up to the ceiling if asked). */
export function normalize(channels: Float32Array[], ceilingDb = -0.3, allowBoost = false) {
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  if (peak === 0) return peak;
  const target = Math.pow(10, ceilingDb / 20);
  const gain = target / peak;
  if (gain < 1 || allowBoost) for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= gain;
  return peak;
}

/** Trim trailing near-silence (keeps at least `minFrames`). */
export function trimTail(channels: Float32Array[], threshold = 0.0005, minFrames = 0): Float32Array[] {
  let last = minFrames;
  for (const ch of channels) {
    for (let i = ch.length - 1; i > last; i--) {
      if (Math.abs(ch[i]) > threshold) {
        last = i;
        break;
      }
    }
  }
  const end = Math.min(channels[0].length, last + 1);
  return channels.map((ch) => ch.slice(0, end));
}
