import { describe, expect, it } from 'vitest';
import { drumForNote, parseMidiMessage, placeRecordedNote, shapeVelocity } from '../music/midiIn';
import { DRUMS } from '../music/drums';

describe('MIDI keyboard input', () => {
  it('reads note on / off, including note-on with velocity 0', () => {
    expect(parseMidiMessage([0x90, 60, 127])).toEqual({ type: 'on', note: 60, velocity: 1, channel: 0 });
    expect(parseMidiMessage([0x99, 36, 64])).toMatchObject({ type: 'on', note: 36, channel: 9 });
    expect(parseMidiMessage([0x80, 60, 40])).toEqual({ type: 'off', note: 60, channel: 0 });
    expect(parseMidiMessage([0x90, 60, 0])).toEqual({ type: 'off', note: 60, channel: 0 });
  });

  it('reads the sustain pedal and all-notes-off, ignores clock and other CCs', () => {
    expect(parseMidiMessage([0xb0, 64, 127])).toEqual({ type: 'sustain', down: true, channel: 0 });
    expect(parseMidiMessage([0xb0, 64, 0])).toEqual({ type: 'sustain', down: false, channel: 0 });
    expect(parseMidiMessage([0xb3, 123, 0])).toEqual({ type: 'allOff', channel: 3 });
    expect(parseMidiMessage([0xb0, 1, 50])).toBeNull();
    expect(parseMidiMessage([0xf8])).toBeNull();
  });

  it('maps drum notes the same way the MIDI export writes them', () => {
    for (const d of DRUMS) expect(drumForNote(d.gm, 'gm')).toBe(d.id);
    expect(drumForNote(40, 'gm')).toBe('snare');
    expect(drumForNote(44, 'gm')).toBe('hat');
    // Pads in a row: C1 up follows the pad order, and every key plays something.
    DRUMS.forEach((d, i) => expect(drumForNote(36 + i, 'pads')).toBe(d.id));
    expect(drumForNote(36 + DRUMS.length, 'pads')).toBe(DRUMS[0].id);
    expect(drumForNote(60, 'gm')).toBeDefined();
    expect(drumForNote(0, 'pads')).toBeDefined();
  });

  it('shapes velocity', () => {
    expect(shapeVelocity(0.5, 'played')).toBe(0.5);
    expect(shapeVelocity(0.5, 'soft')).toBeGreaterThan(0.5);
    expect(shapeVelocity(0.5, 'hard')).toBeLessThan(0.5);
    expect(shapeVelocity(0.1, 'fixed', 0.8)).toBe(0.8);
    expect(shapeVelocity(1, 'soft')).toBe(1);
  });

  it('places recorded notes in the loop, snapped to the grid', () => {
    expect(placeRecordedNote(4.07, 0.4, 16, 0.25)).toEqual({ start: 4, duration: 0.5 });
    expect(placeRecordedNote(17.01, 0.1, 16, 0.25)).toEqual({ start: 1, duration: 0.25 });
    // Played just before the loop restarts: lands on beat 1.
    expect(placeRecordedNote(15.95, 1, 16, 0.25)).toEqual({ start: 0, duration: 1 });
    // Never runs past the end of the loop.
    expect(placeRecordedNote(15, 4, 16, 0.25)).toEqual({ start: 15, duration: 1 });
    expect(placeRecordedNote(-0.02, 0.5, 8, 0)).toEqual({ start: 7.98, duration: 0.02 });
    expect(placeRecordedNote(2.13, 0.31, 8, 0)).toEqual({ start: 2.13, duration: 0.31 });
  });
});
