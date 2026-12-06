/** Drum patterns: a step grid (16ths) per drum, with velocity and rolls (ratchets). Pure, no audio. */
import { Rng } from '../lib/random';
import type { Note } from './types';
import { uid } from './types';

export type DrumId = 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'rim' | 'perc' | 'crash';

export const DRUMS: { id: DrumId; name: string; short: string; gm: number; key: string; color: string }[] = [
  { id: 'kick', name: 'Kick', short: 'KICK', gm: 36, key: 'A', color: '#ff7a45' },
  { id: 'snare', name: 'Snare', short: 'SNR', gm: 38, key: 'S', color: '#ff2bd6' },
  { id: 'clap', name: 'Clap', short: 'CLAP', gm: 39, key: 'D', color: '#ff5c8a' },
  { id: 'rim', name: 'Rim', short: 'RIM', gm: 37, key: 'F', color: '#ffd166' },
  { id: 'hat', name: 'Closed hat', short: 'HAT', gm: 42, key: 'Q', color: '#19f0ff' },
  { id: 'openhat', name: 'Open hat', short: 'OPEN', gm: 46, key: 'W', color: '#5ad8ff' },
  { id: 'perc', name: 'Perc / Tom', short: 'PERC', gm: 45, key: 'E', color: '#9b5cff' },
  { id: 'crash', name: 'Crash', short: 'CRASH', gm: 49, key: 'R', color: '#3ddc97' },
];
export const DRUM_IDS = DRUMS.map((d) => d.id);
export const drumByPitch = (pitch: number) => DRUMS.find((d) => d.gm === pitch);

export type DrumKitId = 'trap' | 'boombap' | 'drill' | 'dark';
export const DRUM_KITS: { value: DrumKitId; label: string }[] = [
  { value: 'trap', label: 'Trap (tight, punchy)' },
  { value: 'boombap', label: 'Boom bap (fat, dusty)' },
  { value: 'drill', label: 'Drill (sharp, crisp)' },
  { value: 'dark', label: 'Dark / Lo-fi (warm, muffled)' },
];

export type Rows = Record<DrumId, number[]>;

export interface DrumPattern {
  /** Steps per bar (16 in 4/4). */
  stepsPerBar: number;
  bars: number;
  /** Velocity per step, 0 = off. */
  vel: Rows;
  /** Hits per step: 1 normal, 2 = 32nds, 3 = 32nd triplets, 4 = 64ths, 6 = 64th triplets. */
  roll: Rows;
  /** Roll volume shape per step: 0 even, 1 fade in (gets louder), -1 fade out. */
  ramp?: Rows;
}

/** Roll speeds you can put on one 16th step. */
export const ROLL_RATES: { hits: number; label: string; name: string }[] = [
  { hits: 1, label: '1', name: 'No roll' },
  { hits: 2, label: '2', name: '1/32 (2 hits)' },
  { hits: 3, label: '3', name: '1/32 triplet (3 hits)' },
  { hits: 4, label: '4', name: '1/64 (4 hits)' },
  { hits: 6, label: '6', name: '1/64 triplet (6 hits)' },
];
export const ROLL_STEPS = ROLL_RATES.map((r) => r.hits);

/** Loudness of each hit in a roll, 0..1 relative to the step's velocity. */
export function rollShape(hits: number, ramp: number): number[] {
  if (hits <= 1) return [1];
  return Array.from({ length: hits }, (_, k) => {
    const x = k / (hits - 1);
    if (ramp > 0) return 0.4 + 0.6 * x;
    if (ramp < 0) return 1 - 0.6 * x;
    return k === 0 ? 1 : 0.62 + (0.3 * k) / hits;
  });
}

export const emptyRows = (n: number, fill = 0): Rows => Object.fromEntries(DRUM_IDS.map((id) => [id, Array(n).fill(fill)])) as Rows;

export function emptyPattern(bars = 2, stepsPerBar = 16): DrumPattern {
  const n = bars * stepsPerBar;
  return { stepsPerBar, bars, vel: emptyRows(n), roll: emptyRows(n, 1), ramp: emptyRows(n) };
}

/** Change the length, repeating the existing bars to fill new ones. */
export function resizePattern(p: DrumPattern, bars: number, stepsPerBar = p.stepsPerBar): DrumPattern {
  const n = bars * stepsPerBar;
  const old = p.bars * p.stepsPerBar;
  const fit = (row: number[], fill: number) => Array.from({ length: n }, (_, i) => (old ? row[i % old] ?? fill : fill));
  return {
    stepsPerBar,
    bars,
    vel: Object.fromEntries(DRUM_IDS.map((id) => [id, fit(p.vel[id] ?? [], 0)])) as Rows,
    roll: Object.fromEntries(DRUM_IDS.map((id) => [id, fit(p.roll[id] ?? [], 1)])) as Rows,
    ramp: Object.fromEntries(DRUM_IDS.map((id) => [id, fit(p.ramp?.[id] ?? [], 0)])) as Rows,
  };
}

/** Turn the grid into MIDI-style notes (GM drum pitches). Swing delays the off-beat 16ths. */
export function patternToNotes(p: DrumPattern, swing = 0, rows: DrumId[] = DRUM_IDS): Note[] {
  const out: Note[] = [];
  const step = 1 / 4; // a 16th in beats
  const total = p.bars * p.stepsPerBar;
  for (const d of DRUMS) {
    if (!rows.includes(d.id)) continue;
    const vel = p.vel[d.id] ?? [];
    const roll = p.roll[d.id] ?? [];
    for (let i = 0; i < total; i++) {
      const v = vel[i] ?? 0;
      if (v <= 0) continue;
      const base = i * step + (i % 2 === 1 ? step * 0.33 * swing : 0);
      const r = Math.max(1, Math.min(8, roll[i] ?? 1));
      const shape = rollShape(r, p.ramp?.[d.id]?.[i] ?? 0);
      for (let k = 0; k < r; k++) {
        const rv = v * shape[k];
        out.push({ id: uid(), pitch: d.gm, start: base + (k * step) / r, duration: Math.min(step / r, 0.2) * 0.9, velocity: Math.min(1, rv) });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/* ---------------- Presets ---------------- */

// One string per drum, one character per 16th (| is ignored for readability):
// X accent, x hit, o soft, 2/3/4 = roll of that many hits, . rest.
interface PresetDef {
  id: string;
  name: string;
  bpm: number;
  kit: DrumKitId;
  swing: number;
  rows: Partial<Record<DrumId, string>>;
}

export const DRUM_PRESETS: PresetDef[] = [
  {
    id: 'trap',
    name: 'Trap',
    bpm: 140,
    kit: 'trap',
    swing: 0,
    rows: {
      kick: 'X......x..X.....|X.....x...x..x..',
      snare: '........X.......|........X.......',
      clap: '........X.......|........X.......',
      hat: 'x.x.x.x.x.x.x2x.|x.x.x.x.x3x.xx4x',
      openhat: '................|..............x.',
    },
  },
  {
    id: 'trap-bounce',
    name: 'Trap bounce',
    bpm: 145,
    kit: 'trap',
    swing: 0.1,
    rows: {
      kick: 'X..x..x...X.....|X..x......x.x..',
      snare: '........X.......|........X.....o.',
      hat: 'xxx.xxx.x3x.xxx.|xxx.xxx.x.x4xx2x',
      openhat: '...x............|...x............',
      perc: '................|.............x.x',
    },
  },
  {
    id: 'drill',
    name: 'Drill',
    bpm: 142,
    kit: 'drill',
    swing: 0,
    rows: {
      kick: 'X.....x...x.....|X.......x.x.....',
      snare: '....X.......X...|....X......o..X.',
      hat: 'x..x..x.x..x.3x.|x..x..x.x..x..x.',
      perc: '...........x....|..x.......x.....',
      rim: '..o.........o...|.......o........',
    },
  },
  {
    id: 'boombap',
    name: 'Boom bap',
    bpm: 90,
    kit: 'boombap',
    swing: 0.55,
    rows: {
      kick: 'X.......x.x.....|X.......x.....x.',
      snare: '....X.......X...|....X.......X...',
      hat: 'x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.',
      openhat: '..............x.|..............x.',
      rim: '................|...........o....',
    },
  },
  {
    id: 'lofi',
    name: 'Lo-fi',
    bpm: 82,
    kit: 'dark',
    swing: 0.6,
    rows: {
      kick: 'X......x..X.....|X......x..x.....',
      snare: '....X.......X..o|....X.......X...',
      hat: 'o.x.o.x.o.x.o.x.|o.x.o.x.o.x.o.x.',
      rim: '..o.............|..o.......o.....',
    },
  },
  {
    id: 'dark-halftime',
    name: 'Dark half-time',
    bpm: 70,
    kit: 'dark',
    swing: 0,
    rows: {
      kick: 'X.........x.....|X.......x.x.....',
      snare: '........X.......|........X.......',
      rim: '...x......x....x|...x......x.....',
      perc: '......x.......x.|......x.....x.x.',
      hat: 'x...x...x...x...|x...x...x...x3x.',
      crash: 'X...............|................',
    },
  },
  {
    id: 'four',
    name: 'Four on the floor',
    bpm: 124,
    kit: 'trap',
    swing: 0.15,
    rows: {
      kick: 'X...X...X...X...|X...X...X...X...',
      clap: '....X.......X...|....X.......X...',
      hat: 'x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.',
      openhat: '..x...x...x...x.|..x...x...x...x.',
    },
  },
];

function parseRow(str: string, n: number): { v: number[]; r: number[] } {
  const chars = str.replace(/\|/g, '').split('');
  const v = Array(n).fill(0);
  const r = Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const c = chars[i % Math.max(1, chars.length)] ?? '.';
    if (c === 'X') v[i] = 1;
    else if (c === 'x') v[i] = 0.8;
    else if (c === 'o') v[i] = 0.45;
    else if ('234'.includes(c)) {
      v[i] = 0.75;
      r[i] = Number(c);
    }
  }
  return { v, r };
}

export function presetPattern(id: string, bars: number, stepsPerBar = 16): DrumPattern {
  const def = DRUM_PRESETS.find((p) => p.id === id) ?? DRUM_PRESETS[0];
  const p = emptyPattern(bars, stepsPerBar);
  for (const d of DRUM_IDS) {
    const str = def.rows[d];
    if (!str) continue;
    const { v, r } = parseRow(str, bars * stepsPerBar);
    p.vel[d] = v;
    p.roll[d] = r;
  }
  return p;
}

/** A fresh beat in a style: starts from the style's groove and changes the details. */
export function generateBeat(styleId: string, bars: number, busy: number, seed?: number, stepsPerBar = 16): { pattern: DrumPattern; seed: number } {
  const rng = new Rng(seed);
  const p = presetPattern(styleId, bars, stepsPerBar);
  const n = bars * stepsPerBar;
  const isTrap = styleId.startsWith('trap') || styleId === 'drill';
  for (let i = 0; i < n; i++) {
    const inBar = i % stepsPerBar;
    const backbeat = p.vel.snare[i] > 0.7 || p.vel.clap[i] > 0.7;
    // Kick: keep the downbeat, move the others around.
    if (inBar !== 0 && !backbeat) {
      if (p.vel.kick[i] > 0 && rng.chance(0.3)) p.vel.kick[i] = 0;
      else if (p.vel.kick[i] === 0 && rng.chance(0.07 + busy * 0.12) && p.vel.kick[i - 1] === 0) p.vel.kick[i] = rng.chance(0.7) ? 0.85 : 0.6;
    }
    // Ghost snares before the backbeat.
    if (!backbeat && p.vel.snare[i] === 0 && rng.chance(busy * 0.06)) p.vel.snare[i] = 0.4;
    // Hats: rolls and gaps are what make trap/drill hats move.
    if (p.vel.hat[i] > 0) {
      if (isTrap && rng.chance(0.08 + busy * 0.18)) {
        p.roll.hat[i] = rng.weighted([2, 3, 4], [3, 2, 1]);
        p.vel.hat[i] = 0.75;
      } else if (rng.chance(0.06)) p.vel.hat[i] = 0;
      else p.vel.hat[i] = inBar % 4 === 0 ? 0.9 : rng.chance(0.4) ? 0.6 : 0.8;
    } else if (rng.chance(busy * 0.1)) p.vel.hat[i] = 0.55;
    if (p.vel.openhat[i] === 0 && inBar % 4 === 3 && rng.chance(0.06 + busy * 0.06)) {
      p.vel.openhat[i] = 0.7;
      p.vel.hat[i] = 0;
    }
    if (rng.chance(busy * 0.04) && p.vel.perc[i] === 0) p.vel.perc[i] = 0.6;
  }
  return { pattern: p, seed: rng.seed };
}
