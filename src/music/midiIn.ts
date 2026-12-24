/** Live MIDI keyboard input: message parsing, drum pad mapping, velocity curves and record snapping. Pure, no audio. */
import { DRUMS, type DrumId } from './drums';

export type MidiInEvent =
  | { type: 'on'; note: number; velocity: number; channel: number }
  | { type: 'off'; note: number; channel: number }
  | { type: 'sustain'; down: boolean; channel: number }
  | { type: 'allOff'; channel: number };

/** Read one raw MIDI message (status byte + data). Returns null for anything we don't use (clock, CCs, sysex…). */
export function parseMidiMessage(data: ArrayLike<number>): MidiInEvent | null {
  if (!data || data.length < 2) return null;
  const status = data[0] & 0xf0;
  const channel = data[0] & 0x0f;
  const d1 = data[1] & 0x7f;
  const d2 = data.length > 2 ? data[2] & 0x7f : 0;
  if (status === 0x90 && d2 > 0) return { type: 'on', note: d1, velocity: d2 / 127, channel };
  // A note-on with velocity 0 is a note-off (most keyboards send it that way).
  if (status === 0x80 || status === 0x90) return { type: 'off', note: d1, channel };
  if (status === 0xb0) {
    if (d1 === 64) return { type: 'sustain', down: d2 >= 64, channel };
    if (d1 === 120 || d1 === 123) return { type: 'allOff', channel };
  }
  return null;
}

export type DrumMap = 'gm' | 'pads';

/** General MIDI drum notes (what most pad controllers send on channel 10). */
const GM: Record<number, DrumId> = {
  35: 'kick', 36: 'kick',
  37: 'rim',
  38: 'snare', 40: 'snare',
  39: 'clap',
  42: 'hat', 44: 'hat',
  46: 'openhat',
  41: 'perc', 43: 'perc', 45: 'perc', 47: 'perc', 48: 'perc', 50: 'perc',
  49: 'crash', 51: 'crash', 52: 'crash', 53: 'crash', 55: 'crash', 57: 'crash', 59: 'crash',
};

/**
 * Which drum a note plays. 'gm' uses the General MIDI drum notes; 'pads' puts the
 * eight pads in a row from C1 (note 36) up, in the order shown in the Drum Machine.
 * Notes outside the map wrap around the eight pads, so every key plays something.
 */
export function drumForNote(note: number, map: DrumMap): DrumId {
  if (map === 'gm' && GM[note]) return GM[note];
  const i = (((note - 36) % DRUMS.length) + DRUMS.length) % DRUMS.length;
  return DRUMS[i].id;
}

export type VelocityCurve = 'played' | 'soft' | 'hard' | 'fixed';

/** Shape how hard you hit the keys. 'soft' makes light playing louder, 'hard' needs more force. */
export function shapeVelocity(v: number, curve: VelocityCurve, fixed = 0.8): number {
  const x = Math.max(0, Math.min(1, v));
  if (curve === 'fixed') return fixed;
  if (curve === 'soft') return Math.pow(x, 0.55);
  if (curve === 'hard') return Math.pow(x, 1.6);
  return x;
}

/** How early (in beats) you can hit the very first note and still have it count as beat 1. */
const EARLY_BEATS = 0.25;

/**
 * Recording position around the start of a take, where `since` is beats since the first beat
 * (negative during the count-in). Slightly early lands on beat 1; earlier than that isn't recorded.
 */
export function firstBeat(since: number): number | null {
  if (since >= 0) return since;
  return since >= -EARLY_BEATS ? 0 : null;
}

/**
 * Turn a played note into a clip note. `start` is the loop position in beats when the
 * key went down, `held` how many beats it sounded. With `snap` > 0 the start moves to the
 * nearest grid line and the length to whole grid steps (at least one).
 */
export function placeRecordedNote(start: number, held: number, lengthBeats: number, snap: number): { start: number; duration: number } {
  const len = Math.max(0.25, lengthBeats);
  let s = ((start % len) + len) % len;
  let d = Math.max(0.03, held);
  if (snap > 0) {
    s = Math.round(s / snap) * snap;
    if (s >= len - 1e-6) s = 0;
    d = Math.max(snap, Math.round(d / snap) * snap);
  }
  d = Math.min(d, len - s);
  return { start: +s.toFixed(4), duration: +d.toFixed(4) };
}
