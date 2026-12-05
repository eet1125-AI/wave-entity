import { Rng } from '../lib/random';
import { FLAT_NAMES, NOTE_NAMES, getScale } from './theory';
import type { Note } from './types';
import { uid } from './types';

export type Extension = 'triad' | '7' | '9' | 'add9' | '11' | '6' | 'sus2' | 'sus4' | 'power';
export type Voicing = 'close' | 'open' | 'drop2' | 'spread';

export const EXTENSIONS: { value: Extension; label: string }[] = [
  { value: 'triad', label: 'Triad' },
  { value: '7', label: '7th' },
  { value: '9', label: '9th' },
  { value: 'add9', label: 'add9' },
  { value: '11', label: '11th' },
  { value: '6', label: '6th' },
  { value: 'sus2', label: 'sus2' },
  { value: 'sus4', label: 'sus4' },
  { value: 'power', label: 'Power (5)' },
];

export const VOICINGS: { value: Voicing; label: string }[] = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'drop2', label: 'Drop 2' },
  { value: 'spread', label: 'Spread (bass)' },
];

export const CHORD_MOODS = ['dark', 'emotional', 'suspenseful', 'aggressive', 'sad', 'hopeful', 'cinematic', 'mysterious'] as const;
export type ChordMood = (typeof CHORD_MOODS)[number];

export const GENRES = ['trap', 'drill', 'boom bap', 'r&b', 'lo-fi', 'cinematic', 'pop', 'edm'] as const;
export type Genre = (typeof GENRES)[number];

export interface Chord {
  id: string;
  /** Scale degree (0-based) of the chord root inside its harmony scale. */
  degree: number;
  /** Scale the chord is built from. Usually the key's scale; borrowed chords use another one. */
  harmonyScaleId: string;
  /** Root of that harmony scale (the key root). */
  keyRoot: number;
  ext: Extension;
  inversion: number;
  voicing: Voicing;
  /** Length in beats. */
  duration: number;
  /** True if it comes from a different scale than the key's (borrowed chord). */
  borrowed: boolean;
}

export interface ChordParams {
  root: number;
  scaleId: string;
  count: number;
  mood: ChordMood;
  genre: Genre;
  complexity: number; // 0..1
  beatsPerChord: number;
  voiceLeading: boolean;
  seed?: number;
}

export const DEFAULT_CHORD_PARAMS: ChordParams = {
  root: 9,
  scaleId: 'minor',
  count: 4,
  mood: 'dark',
  genre: 'trap',
  complexity: 0.35,
  beatsPerChord: 4,
  voiceLeading: true,
};

/** Seven-note scale used to stack thirds. Pentatonic/symmetric scales borrow a parent scale. */
export function harmonyScale(scaleId: string): string {
  const map: Record<string, string> = {
    minorPent: 'minor',
    blues: 'minor',
    majorPent: 'major',
    diminished: 'harmonicMinor',
    wholeTone: 'lydian',
  };
  return map[scaleId] ?? scaleId;
}

const STACKS: Record<Extension, number[]> = {
  triad: [0, 2, 4],
  '7': [0, 2, 4, 6],
  '9': [0, 2, 4, 6, 8],
  add9: [0, 2, 4, 8],
  '11': [0, 2, 4, 6, 8, 10],
  '6': [0, 2, 4, 5],
  sus2: [0, 1, 4],
  sus4: [0, 3, 4],
  power: [0, 4, 7],
};

/** Semitone offsets of the chord tones above the chord root, ascending. */
export function chordIntervals(c: Chord): number[] {
  const iv = getScale(c.harmonyScaleId).intervals;
  const n = iv.length;
  const base = iv[c.degree % n];
  return STACKS[c.ext].map((step) => {
    const idx = c.degree + step;
    return iv[idx % n] + 12 * Math.floor(idx / n) - base;
  });
}

export function chordRootPc(c: Chord): number {
  const iv = getScale(c.harmonyScaleId).intervals;
  return (c.keyRoot + iv[c.degree % iv.length]) % 12;
}

function useFlats(keyRoot: number, scaleId: string): boolean {
  const minor = getScale(scaleId).minor;
  const flatMajor = [5, 10, 3, 8, 1, 6];
  const flatMinor = [2, 7, 0, 5, 10, 3];
  return minor ? flatMinor.includes(keyRoot) : flatMajor.includes(keyRoot);
}

export function pcName(pc: number, flats: boolean): string {
  return (flats ? FLAT_NAMES : NOTE_NAMES)[((pc % 12) + 12) % 12];
}

/** Quality suffix from the set of intervals (mod 12). */
function suffix(ivs: number[], ext: Extension): string {
  const s = new Set(ivs.map((x) => x % 12));
  if (ext === 'power') return '5';
  if (ext === 'sus2' || ext === 'sus4') {
    const sus = ext;
    return s.has(7) ? sus : `${sus}(b5)`;
  }
  const min3 = s.has(3);
  const maj3 = s.has(4);
  const dim5 = s.has(6) && !s.has(7);
  const aug5 = s.has(8) && !s.has(7) && maj3;
  const has = (x: number) => s.has(x);
  let q = maj3 ? '' : min3 ? 'm' : '';
  if (dim5 && min3) q = 'dim';
  if (aug5) q = 'aug';
  if (ext === 'triad') return q;
  if (ext === '6') return `${min3 ? 'm' : ''}6`;
  if (ext === 'add9') {
    const nine = has(2) ? 'add9' : has(1) ? 'add(b9)' : 'add9';
    return `${q === 'm' ? 'm' : q === 'dim' ? 'dim' : ''}${nine}`;
  }
  // Seventh family
  const b7 = has(10);
  const M7 = has(11);
  const d7 = has(9) && dim5 && !b7 && !M7;
  let base: string;
  if (q === 'dim') base = d7 ? 'dim7' : 'm7b5';
  else if (q === 'aug') base = M7 ? 'maj7#5' : '7#5';
  else if (q === 'm') base = M7 ? 'm(maj7)' : 'm7';
  else base = M7 ? 'maj7' : '7';
  if (ext === '7') return base;
  const nine = has(2) ? '9' : has(1) ? 'b9' : '9';
  if (ext === '9') {
    if (nine === 'b9') return `${base}(b9)`;
    if (base === 'maj7') return 'maj9';
    if (base === '7') return '9';
    if (base === 'm7') return 'm9';
    return `${base}(9)`;
  }
  // 11
  if (base === 'm7') return 'm11';
  if (base === '7') return '11';
  if (base === 'maj7') return 'maj7(11)';
  return `${base}(11)`;
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

/** Spell a pitch class on a given letter (0=C..6=B), e.g. pc 10 on letter B → "Bb". */
function spell(letter: number, pc: number): string {
  const l = ((letter % 7) + 7) % 7;
  let diff = (((pc - LETTER_PC[l]) % 12) + 12) % 12;
  if (diff > 6) diff -= 12;
  const name = LETTERS[l] + (diff > 0 ? '#'.repeat(diff) : 'b'.repeat(-diff));
  // Producers read "F" more easily than "E#": avoid double accidentals and white-key enharmonics.
  if (Math.abs(diff) > 1 || ['E#', 'B#', 'Cb', 'Fb'].includes(name)) return (diff > 0 ? NOTE_NAMES : FLAT_NAMES)[pc % 12];
  return name;
}

/** Letter index of the key's tonic, using flats or sharps the way the key signature would. */
function tonicLetter(keyRoot: number, scaleId: string): number {
  const name = pcName(keyRoot, useFlats(keyRoot, scaleId));
  return LETTERS.indexOf(name[0]);
}

export function chordName(c: Chord): string {
  const rootPc = chordRootPc(c);
  const ivs = chordIntervals(c);
  const sevenNote = getScale(c.harmonyScaleId).intervals.length === 7;
  const rootLetter = tonicLetter(c.keyRoot, c.harmonyScaleId === 'phrygian' || c.borrowed ? 'minor' : c.harmonyScaleId) + c.degree;
  const flats = useFlats(c.keyRoot, c.harmonyScaleId);
  const rootName = sevenNote ? spell(rootLetter, rootPc) : pcName(rootPc, flats);
  let name = rootName + suffix(ivs, c.ext);
  const inv = c.inversion % ivs.length;
  if (inv > 0) {
    const stepIdx = STACKS[c.ext][inv];
    const bassPc = (rootPc + ivs[inv]) % 12;
    name += `/${sevenNote && c.ext !== 'power' ? spell(rootLetter + stepIdx, bassPc) : pcName(bassPc, flats)}`;
  }
  return name;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function romanNumeral(c: Chord, keyScaleId: string): string {
  const ivs = chordIntervals(c);
  const s = new Set(ivs.map((x) => x % 12));
  const minor = s.has(3) && !s.has(4);
  const dim = minor && s.has(6) && !s.has(7);
  const keyIv = getScale(harmonyScale(keyScaleId)).intervals;
  const pcOff = (chordRootPc(c) - c.keyRoot + 12) % 12;
  // Name the numeral after the nearest diatonic degree of the key, with b/# if altered.
  let deg = keyIv.indexOf(pcOff);
  let acc = '';
  if (deg < 0) {
    deg = keyIv.findIndex((x) => x === pcOff + 1);
    acc = 'b';
    if (deg < 0) {
      deg = keyIv.findIndex((x) => x === pcOff - 1);
      acc = '#';
    }
    if (deg < 0) deg = 0;
  }
  let r = ROMAN[deg % 7];
  if (minor) r = r.toLowerCase();
  if (dim) r += '°';
  return acc + r;
}

export function chordPitchClasses(c: Chord): number[] {
  const root = chordRootPc(c);
  return chordIntervals(c).map((x) => (root + x) % 12);
}

/** Actual MIDI notes for the chord with inversion and voicing applied. Root sits around C3–B3. */
export function chordPitches(c: Chord, centre = 52): number[] {
  const root = chordRootPc(c);
  let base = 48 + root; // C3..B3
  if (base > centre + 4) base -= 12;
  let notes = chordIntervals(c).map((x) => base + x);
  const inv = c.inversion % notes.length;
  for (let i = 0; i < inv; i++) notes[i] += 12;
  notes.sort((a, b) => a - b);
  switch (c.voicing) {
    case 'open':
      if (notes.length >= 3) notes[1] += 12;
      break;
    case 'drop2':
      if (notes.length >= 4) notes[notes.length - 2] -= 12;
      else if (notes.length === 3) notes[1] -= 12;
      break;
    case 'spread':
      notes = [notes[0] - 12, ...notes.slice(1).map((n) => n), notes[0] + 12];
      break;
  }
  notes.sort((a, b) => a - b);
  // Keep it in a sensible register.
  while (notes[0] < 28) notes = notes.map((n) => n + 12);
  while (notes[notes.length - 1] > 96) notes = notes.map((n) => n - 12);
  return [...new Set(notes)];
}

/** Pick the inversion of each chord that moves the least from the previous chord. */
export function applyVoiceLeading(chords: Chord[]): Chord[] {
  const out: Chord[] = [];
  let prev: number[] | null = null;
  for (const c of chords) {
    if (!prev) {
      out.push(c);
      prev = chordPitches(c);
      continue;
    }
    const n = chordIntervals(c).length;
    let best = c;
    let bestCost = Infinity;
    for (let inv = 0; inv < n; inv++) {
      const cand = { ...c, inversion: inv };
      const p = chordPitches(cand);
      const avgPrev = prev.reduce((a, b) => a + b, 0) / prev.length;
      const avg = p.reduce((a, b) => a + b, 0) / p.length;
      // Cost: distance of each note to its nearest previous note + drift of the centre.
      const cost = p.reduce((sum, x) => sum + Math.min(...prev!.map((y) => Math.abs(x - y))), 0) + Math.abs(avg - avgPrev) * 0.8;
      if (cost < bestCost) {
        bestCost = cost;
        best = cand;
      }
    }
    out.push(best);
    prev = chordPitches(best);
  }
  return out;
}

// ---------- Progression generation ----------

/** A progression token: diatonic degree (number) or a borrowed chord symbol. */
type Token = number | 'bII' | 'V' | 'iv' | 'bVI' | 'bVII' | 'IV' | 'bIII';

const MINOR_TEMPLATES: Record<ChordMood, Token[][]> = {
  dark: [[0, 5, 6, 0], [0, 0, 5, 4], [0, 3, 5, 4], [0, 'bII', 0, 'bII'], [0, 5, 3, 'V'], [0, 6, 5, 'V'], [0, 5, 0, 6]],
  aggressive: [[0, 'bII', 0, 'bII'], [0, 0, 5, 'bII'], [0, 6, 5, 6], [0, 3, 0, 'V'], [0, 5, 'bII', 'V']],
  emotional: [[0, 5, 2, 6], [5, 6, 0, 0], [0, 3, 6, 2], [5, 2, 6, 0], [0, 6, 5, 3]],
  sad: [[0, 5, 3, 4], [0, 3, 5, 'V'], [5, 3, 0, 4], [0, 2, 5, 3], [3, 0, 5, 'V']],
  suspenseful: [[0, 'bII', 0, 'V'], [0, 3, 'bII', 'V'], [0, 5, 'V', 0], [0, 0, 'bII', 'bII']],
  mysterious: [[0, 6, 5, 'bII'], [0, 'IV', 0, 'IV'], [0, 2, 3, 'V'], [0, 'bII', 6, 5]],
  cinematic: [[0, 5, 2, 6], [0, 5, 3, 'V'], [5, 6, 0, 4], [0, 2, 6, 3], [5, 3, 0, 'V']],
  hopeful: [[5, 2, 6, 0], [2, 6, 0, 5], [0, 5, 2, 6], [5, 6, 2, 2]],
};

const MAJOR_TEMPLATES: Record<ChordMood, Token[][]> = {
  hopeful: [[0, 4, 5, 3], [3, 0, 4, 5], [0, 3, 5, 4], [0, 5, 3, 4]],
  emotional: [[5, 3, 0, 4], [0, 5, 3, 4], [3, 4, 2, 5], [0, 2, 5, 3]],
  sad: [[5, 3, 0, 4], [0, 'iv', 0, 'iv'], [5, 4, 3, 3], [3, 'iv', 0, 0]],
  cinematic: [[0, 'bVI', 'bVII', 0], [5, 3, 0, 'bVII'], [0, 2, 3, 'iv']],
  dark: [[0, 'bVI', 'iv', 0], [0, 'bVII', 'bVI', 'bVII'], [5, 'bVI', 'bVII', 5]],
  aggressive: [[0, 'bII', 0, 'bVII'], [0, 'bIII', 'bVII', 0], [0, 'bVI', 0, 'bVII']],
  suspenseful: [[0, 'iv', 'bVI', 4], [5, 'bVI', 4, 4], [0, 'bIII', 'iv', 4]],
  mysterious: [[0, 'bVII', 3, 'iv'], [0, 1, 0, 1], [3, 'iv', 0, 'bVI']],
};

/** Resolve a token into (degree, harmony scale, borrowed?). */
function resolveToken(tok: Token, keyScale: string): { degree: number; scale: string; borrowed: boolean } {
  if (typeof tok === 'number') return { degree: tok, scale: keyScale, borrowed: false };
  switch (tok) {
    case 'bII':
      return { degree: 1, scale: 'phrygian', borrowed: keyScale !== 'phrygian' };
    case 'V':
      return { degree: 4, scale: 'harmonicMinor', borrowed: keyScale !== 'harmonicMinor' };
    case 'IV':
      return { degree: 3, scale: 'dorian', borrowed: keyScale !== 'dorian' };
    case 'iv':
      return { degree: 3, scale: 'minor', borrowed: true };
    case 'bVI':
      return { degree: 5, scale: 'minor', borrowed: true };
    case 'bVII':
      return { degree: 6, scale: 'minor', borrowed: true };
    case 'bIII':
      return { degree: 2, scale: 'minor', borrowed: true };
  }
}

function genreExtension(rng: Rng, genre: Genre, complexity: number, degree: number): Extension {
  const r = rng.next();
  const c = complexity;
  switch (genre) {
    case 'r&b':
    case 'lo-fi':
      if (r < 0.35 + c * 0.4) return rng.pick(['9', '7', '9', '11'] as const);
      return r < 0.85 ? '7' : 'add9';
    case 'cinematic':
      if (r < c * 0.5) return rng.pick(['add9', 'sus2', 'sus4', '9'] as const);
      return r < 0.7 ? 'triad' : 'add9';
    case 'edm':
      if (r < c * 0.4) return rng.pick(['sus2', 'add9', 'sus4'] as const);
      return 'triad';
    case 'pop':
      if (r < c * 0.4) return rng.pick(['add9', '7', 'sus2'] as const);
      return 'triad';
    case 'drill':
      if (r < c * 0.35) return rng.pick(['7', 'add9'] as const);
      return 'triad';
    case 'boom bap':
      if (r < 0.25 + c * 0.45) return rng.pick(['7', '9', '7'] as const);
      return 'triad';
    case 'trap':
    default:
      if (r < c * 0.45) return rng.pick(['7', 'add9', degree === 0 ? '9' : '7'] as const);
      return 'triad';
  }
}

export function generateProgression(p: ChordParams): { chords: Chord[]; seed: number } {
  const rng = new Rng(p.seed);
  const keyScale = harmonyScale(p.scaleId);
  const minorKey = getScale(keyScale).minor;
  const pool = (minorKey ? MINOR_TEMPLATES : MAJOR_TEMPLATES)[p.mood];
  const first = rng.pick(pool);
  let tokens: Token[] = [...first];
  // More chords: chain a second template, ending with a turnaround.
  while (tokens.length < p.count) {
    const next = rng.pick(pool);
    tokens = tokens.concat(next);
  }
  tokens = tokens.slice(0, p.count);
  // Complexity: occasionally swap in a borrowed or substitute chord (never the first one).
  for (let i = 1; i < tokens.length; i++) {
    if (rng.chance(p.complexity * 0.25)) {
      const subs: Token[] = minorKey ? ['bII', 'V', 'IV', 5, 6, 3] : ['iv', 'bVI', 'bVII', 5, 3, 1];
      tokens[i] = rng.pick(subs);
    }
  }
  let chords: Chord[] = tokens.map((tok) => {
    const r = resolveToken(tok, keyScale);
    let ext = genreExtension(rng, p.genre, p.complexity, r.degree);
    // The V of harmonic minor sounds best as a plain triad or 7th.
    if (tok === 'V' && !['triad', '7'].includes(ext)) ext = rng.chance(0.5) ? '7' : 'triad';
    return {
      id: uid('c'),
      degree: r.degree,
      harmonyScaleId: r.scale,
      keyRoot: p.root,
      ext,
      inversion: 0,
      voicing: p.genre === 'cinematic' ? 'spread' : p.genre === 'r&b' || p.genre === 'lo-fi' ? 'drop2' : 'close',
      duration: p.beatsPerChord,
      borrowed: r.borrowed,
    } as Chord;
  });
  // Trap / drill: sometimes split the last chord in two for movement.
  if ((p.genre === 'trap' || p.genre === 'drill') && p.beatsPerChord >= 4 && chords.length >= 2 && rng.chance(0.25 + p.complexity * 0.3)) {
    const last = chords[chords.length - 1];
    const half = last.duration / 2;
    const extra = { ...last, id: uid('c'), degree: (last.degree + rng.pick([1, 6])) % 7, duration: half };
    chords[chords.length - 1] = { ...last, duration: half };
    chords.push(extra);
  }
  if (p.voiceLeading) chords = applyVoiceLeading(chords);
  return { chords, seed: rng.seed };
}

export function progressionLength(chords: Chord[]): number {
  return chords.reduce((a, c) => a + c.duration, 0);
}

/** Turn chords into notes (block chords) for playback / export. */
export function chordsToNotes(chords: Chord[], rhythm: 'block' | 'stabs' | 'arp' = 'block'): Note[] {
  const out: Note[] = [];
  let t = 0;
  for (const c of chords) {
    const pitches = chordPitches(c);
    if (rhythm === 'block') {
      for (const p of pitches) out.push({ id: uid(), pitch: p, start: t, duration: c.duration * 0.98, velocity: 0.72 });
    } else if (rhythm === 'stabs') {
      const hits = [0, 1.5, 3].filter((h) => h < c.duration);
      for (const h of hits) for (const p of pitches) out.push({ id: uid(), pitch: p, start: t + h, duration: 0.45, velocity: h === 0 ? 0.8 : 0.65 });
    } else {
      const step = 0.5;
      let i = 0;
      for (let b = 0; b < c.duration - 1e-6; b += step) {
        const p = pitches[i % pitches.length] + (Math.floor(i / pitches.length) % 2 ? 12 : 0);
        out.push({ id: uid(), pitch: p, start: t + b, duration: step * 0.9, velocity: 0.7 });
        i++;
      }
    }
    t += c.duration;
  }
  return out;
}

/** Chord timeline for melody/bass generators: when each chord plays and its pitch classes. */
export interface ChordSlot {
  start: number;
  end: number;
  pcs: number[];
  rootPc: number;
}

export function chordSlots(chords: Chord[]): ChordSlot[] {
  let t = 0;
  return chords.map((c) => {
    const slot = { start: t, end: t + c.duration, pcs: chordPitchClasses(c), rootPc: chordRootPc(c) };
    t += c.duration;
    return slot;
  });
}

export type BassStyle = 'sustain' | 'trap' | 'pulse' | 'walking' | 'boombap';

export const BASS_STYLES: { value: BassStyle; label: string }[] = [
  { value: 'sustain', label: 'Long roots' },
  { value: 'trap', label: 'Trap bounce' },
  { value: 'pulse', label: '8th pulse' },
  { value: 'boombap', label: 'Boom bap' },
  { value: 'walking', label: 'Walking' },
];

export function generateBassline(chords: Chord[], style: BassStyle, seed?: number): Note[] {
  const rng = new Rng(seed);
  const slots = chordSlots(chords);
  const out: Note[] = [];
  const bassPitch = (pc: number) => 36 + ((pc - 36 + 120) % 12); // C2..B2
  slots.forEach((s, si) => {
    const root = bassPitch(s.rootPc);
    const fifth = root + 7;
    const len = s.end - s.start;
    const add = (start: number, dur: number, pitch: number, vel = 0.85) => {
      if (start < len - 1e-6) out.push({ id: uid(), pitch, start: s.start + start, duration: Math.min(dur, len - start) * 0.96, velocity: vel });
    };
    switch (style) {
      case 'sustain':
        add(0, len, root);
        break;
      case 'pulse':
        for (let b = 0; b < len; b += 0.5) add(b, 0.45, b % 2 === 1.5 && rng.chance(0.3) ? root + 12 : root, b % 1 === 0 ? 0.9 : 0.7);
        break;
      case 'trap': {
        const pattern = rng.pick([
          [0, 0.75, 1.5, 2.5, 3.25],
          [0, 1.5, 2.75, 3.5],
          [0, 0.75, 2, 3],
          [0, 2.25, 3],
        ]);
        pattern.forEach((h, i) => {
          const next = pattern[i + 1] ?? len;
          const pitch = i === 0 ? root : rng.pick([root, root, root + 12, fifth, root]);
          add(h, next - h, pitch, i === 0 ? 0.95 : 0.8);
        });
        break;
      }
      case 'boombap':
        add(0, 1.4, root, 0.95);
        add(1.5, 0.5, root, 0.75);
        add(2.5, 0.9, rng.chance(0.5) ? fifth : root, 0.8);
        if (len > 3.5) add(3.5, 0.5, root + (rng.chance(0.4) ? 12 : 0), 0.7);
        break;
      case 'walking': {
        const nextRoot = bassPitch(slots[(si + 1) % slots.length].rootPc);
        const tones = [root, root + (s.pcs.includes((s.rootPc + 3) % 12) ? 3 : 4), fifth];
        for (let b = 0; b < len; b += 1) {
          const isLast = b + 1 >= len;
          const pitch = isLast ? nextRoot + (nextRoot > root ? -1 : 1) : tones[Math.floor(b) % tones.length];
          add(b, 0.95, pitch, b === 0 ? 0.9 : 0.75);
        }
        break;
      }
    }
  });
  return out;
}
