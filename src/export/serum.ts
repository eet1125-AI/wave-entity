/**
 * Serum 2 preset export (.SerumPreset).
 *
 * The format is not published by Xfer. It was reverse engineered by the community
 * (KennethWussmann/serum-preset-packager, CharlesBT/node-serum2-preset-packager):
 *   "XferJson\0" + u32 len(meta) + u32 0 + meta JSON
 *   + u32 len(cbor) + u32 2 + zstd(cbor(data))
 * We start from an Init preset (serum2-init.json, from node-serum2-preset-packager, MIT)
 * and set the parameters whose meaning is known. Everything else stays at Serum's default.
 */
import type { SynthPatch } from '../audio/patch';
import INIT from './serum2-init.json';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const FLOAT_KEYS = new Set(['curveVals', 'detuneFactor', 'lfo', 'version', 'xVals', 'yVals']);
const isFloatKey = (k?: string) => !!k && (k.startsWith('kParam') || k.startsWith('kUIParam') || FLOAT_KEYS.has(k));

/** Minimal CBOR encoder (RFC 8949) for the JSON-like preset tree. */
export function encodeCbor(value: Json): Uint8Array {
  const out: number[] = [];
  const head = (major: number, n: number) => {
    if (n < 24) out.push((major << 5) | n);
    else if (n < 0x100) out.push((major << 5) | 24, n);
    else if (n < 0x10000) out.push((major << 5) | 25, n >> 8, n & 0xff);
    else if (n < 0x100000000) out.push((major << 5) | 26, (n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
    else {
      const hi = Math.floor(n / 0x100000000);
      const lo = n >>> 0;
      out.push((major << 5) | 27, (hi >>> 24) & 0xff, (hi >> 16) & 0xff, (hi >> 8) & 0xff, hi & 0xff, (lo >>> 24) & 0xff, (lo >> 16) & 0xff, (lo >> 8) & 0xff, lo & 0xff);
    }
  };
  const f64 = (x: number) => {
    const b = new DataView(new ArrayBuffer(8));
    b.setFloat64(0, x);
    out.push(0xfb);
    for (let i = 0; i < 8; i++) out.push(b.getUint8(i));
  };
  const enc = (v: Json, key?: string) => {
    if (v === null) out.push(0xf6);
    else if (v === true) out.push(0xf5);
    else if (v === false) out.push(0xf4);
    else if (typeof v === 'number') {
      if (!isFloatKey(key) && Number.isInteger(v) && Math.abs(v) < 2 ** 53) {
        if (v >= 0) head(0, v);
        else head(1, -1 - v);
      } else f64(v);
    } else if (typeof v === 'string') {
      const bytes = new TextEncoder().encode(v);
      head(3, bytes.length);
      for (const b of bytes) out.push(b);
    } else if (Array.isArray(v)) {
      head(4, v.length);
      v.forEach((x) => enc(x, key));
    } else {
      const keys = Object.keys(v);
      head(5, keys.length);
      for (const k of keys) {
        enc(k);
        enc(v[k], k);
      }
    }
  };
  enc(value);
  return new Uint8Array(out);
}

/** A valid Zstandard frame using raw (stored) blocks: no compression library needed. */
export function zstdStore(data: Uint8Array): Uint8Array {
  const MAX = 128 * 1024;
  const blocks = Math.max(1, Math.ceil(data.length / MAX));
  const out = new Uint8Array(4 + 1 + 4 + blocks * 3 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0xfd2fb528, true); // magic
  out[4] = 0xa0; // FCS = 4 bytes, single segment
  dv.setUint32(5, data.length, true);
  let o = 9;
  for (let i = 0; i < blocks; i++) {
    const chunk = data.subarray(i * MAX, Math.min(data.length, (i + 1) * MAX));
    const last = i === blocks - 1 ? 1 : 0;
    const h = last | (0 << 1) | (chunk.length << 3); // Raw_Block
    out[o] = h & 0xff;
    out[o + 1] = (h >> 8) & 0xff;
    out[o + 2] = (h >> 16) & 0xff;
    out.set(chunk, o + 3);
    o += 3 + chunk.length;
  }
  return out;
}

/** Serum's filter knob: 0..1, logarithmic from about 8 Hz to 22 kHz (0.5 = ~425 Hz). */
export const cutoffToSerum = (hz: number) => Math.min(1, Math.max(0, Math.log(Math.max(8, hz) / 8) / Math.log(22050 / 8)));

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const DEFAULT_FLEX = { curveVals: [0.4999999701976776, 0.4999999701976776], numPoints: 1, xVals: [0, 1], yVals: [1, 0] };

/** Map a Sound Lab patch onto Serum 2 parameters. */
export function patchToSerumData(patch: SynthPatch): Record<string, Json> {
  const d = structuredClone(INIT) as Record<string, Json>;
  const set = (section: string, params: Record<string, Json>, sub?: string) => {
    const sec = (d[section] ?? {}) as Record<string, Json>;
    const target = (sub ? sec[sub] : sec) as Record<string, Json>;
    const cur = target.plainParams;
    target.plainParams = { ...(cur && typeof cur === 'object' ? (cur as Record<string, Json>) : {}), ...params };
    d[section] = sec;
  };
  const oscParams = (o: SynthPatch['osc1']) => ({
    kParamEnable: o.on && o.level > 0 ? 1 : 0,
    kParamVolume: clamp(o.level, 0, 1) ** 2,
    kParamOctave: clamp(o.octave, -4, 4),
    kParamUnison: clamp(Math.round(o.unison), 1, 16),
    kParamDetune: clamp(o.spread / 100, 0, 1),
  });
  set('Oscillator0', oscParams(patch.osc1));
  set('Oscillator1', oscParams(patch.osc2));
  if (patch.noise > 0) set('Oscillator3', { kParamEnable: 1, kParamVolume: clamp(patch.noise, 0, 1) ** 2 });
  if (patch.sub > 0) set('Oscillator4', { kParamEnable: 1, kParamVolume: clamp(patch.sub, 0, 1) ** 2 });
  const env = (e: SynthPatch['amp']) => ({
    kParamAttack: clamp(e.attack, 0, 32),
    kParamDecay: clamp(e.decay, 0, 32),
    kParamSustain: clamp(e.sustain, 0, 1),
    kParamRelease: clamp(e.release, 0, 32),
  });
  set('Env0', env(patch.amp));
  set('Env1', env(patch.fenv));
  if (patch.filter.cutoff < 19000 || patch.filter.resonance > 1) {
    set('VoiceFilter0', { kParamEnable: 1, kParamFreq: cutoffToSerum(patch.filter.cutoff), kParamReso: clamp(patch.filter.resonance * 5, 0, 100) });
  }
  set('Global0', patch.mono ? { kParamMonoToggle: 1, kParamPolyCount: 1 } : { kParamPolyCount: 16 });
  const drive = Math.max(patch.fx.distortion, patch.fx.saturation * 0.6);
  if (drive > 0.02) {
    const rack = d.FXRack0 as Record<string, Json>;
    rack.FX = [
      {
        FXDistortion: { plainParams: { kParamDrive: clamp(drive * 100, 0, 100), kParamWet: clamp(40 + drive * 60, 0, 100) } },
        flex: [DEFAULT_FLEX, DEFAULT_FLEX],
        kUIParamMixOrGain: 0,
        type: 0,
      },
    ];
  }
  return d;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const u32pair = (a: number, b: number) => {
  const x = new Uint8Array(8);
  const dv = new DataView(x.buffer);
  dv.setUint32(0, a, true);
  dv.setUint32(4, b, true);
  return x;
};

function hex32(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function buildSerumPreset(patch: SynthPatch, author = 'WAVE ENTITY'): Uint8Array {
  const data = patchToSerumData(patch);
  const tags = [patch.mono ? 'Mono' : 'Poly', patch.category.includes('Bass') ? 'Bass' : patch.category.includes('Pad') || patch.category === 'Atmosphere' ? 'Pad' : patch.category.includes('Lead') ? 'Lead' : 'Synth'];
  const meta = {
    fileType: 'SerumPreset',
    hash: hex32(),
    presetAuthor: author,
    presetDescription: `Made in WAVE ENTITY Sound Lab (${patch.category})`,
    presetName: patch.name,
    product: 'Serum2',
    productVersion: '2.0.19',
    tags,
    url: 'https://xferrecords.com/',
    vendor: 'Xfer Records',
    version: 7.0,
  };
  Object.assign(data, { presetName: patch.name, presetAuthor: author, presetDescription: meta.presetDescription, tags });
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  const cbor = encodeCbor(data as Json);
  return concat([new TextEncoder().encode('XferJson\0'), u32pair(metaBytes.length, 0), metaBytes, u32pair(cbor.length, 2), zstdStore(cbor)]);
}

/* ---------------- MIDI CC fallback (Web MIDI → loopMIDI → Serum MIDI Learn) ---------------- */

export interface CcDef {
  cc: number;
  label: string;
  value: (p: SynthPatch) => number; // 0..1
}

export const SERUM_CC_MAP: CcDef[] = [
  { cc: 20, label: 'Filter cutoff', value: (p) => cutoffToSerum(p.filter.cutoff) },
  { cc: 21, label: 'Filter resonance', value: (p) => clamp(p.filter.resonance / 20, 0, 1) },
  { cc: 22, label: 'Amp attack', value: (p) => clamp(Math.sqrt(p.amp.attack / 4), 0, 1) },
  { cc: 23, label: 'Amp decay', value: (p) => clamp(Math.sqrt(p.amp.decay / 8), 0, 1) },
  { cc: 24, label: 'Amp sustain', value: (p) => clamp(p.amp.sustain, 0, 1) },
  { cc: 25, label: 'Amp release', value: (p) => clamp(Math.sqrt(p.amp.release / 8), 0, 1) },
  { cc: 26, label: 'Osc A level', value: (p) => (p.osc1.on ? clamp(p.osc1.level, 0, 1) : 0) },
  { cc: 27, label: 'Osc B level', value: (p) => (p.osc2.on ? clamp(p.osc2.level, 0, 1) : 0) },
  { cc: 28, label: 'Unison detune', value: (p) => clamp(p.osc1.spread / 100, 0, 1) },
  { cc: 29, label: 'Sub level', value: (p) => clamp(p.sub, 0, 1) },
  { cc: 30, label: 'Noise level', value: (p) => clamp(p.noise, 0, 1) },
  { cc: 31, label: 'Distortion', value: (p) => clamp(Math.max(p.fx.distortion, p.fx.saturation * 0.6), 0, 1) },
  { cc: 85, label: 'Reverb mix', value: (p) => clamp(p.fx.reverb, 0, 1) },
  { cc: 86, label: 'Delay mix', value: (p) => clamp(p.fx.delay, 0, 1) },
  { cc: 87, label: 'Macro 1 (intensity)', value: (p) => clamp(p.intensity, 0, 1) },
];

export const ccValue = (def: CcDef, p: SynthPatch) => Math.round(clamp(def.value(p), 0, 1) * 127);
