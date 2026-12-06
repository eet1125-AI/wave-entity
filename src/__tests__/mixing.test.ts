import { describe, expect, it } from 'vitest';
import { sessionParts, sessionLoopBeats } from '../state/session';
import type { AppState } from '../state/store';

const n = (pitch: number) => ({ id: String(pitch), pitch, start: 0, duration: 1, velocity: 0.8 });
const layer = (notes: ReturnType<typeof n>[]) => ({ notes, voice: 'grandPiano', volumeDb: 0, muted: false });

function fakeState(over: Partial<AppState> = {}): AppState {
  return {
    roulette: { layers: { main: layer([n(60)]), counter: layer([]), variation: layer([]) }, lengthBeats: 16 },
    chords: { progression: [], rhythm: 'block', bass: [n(36)], voice: 'strings', bassVoice: 'subBass', volumeDb: 0, bassVolumeDb: 0 },
    lab808: { notes: [n(36)], lengthBeats: 8, sound: {} },
    mix: { melody: true, chords: true, bass: true, b808: true, drums: false },
    solo: [],
    drums: { pattern: { stepsPerBar: 16, bars: 1, vel: {}, roll: {} }, kit: 'trap', swing: 0, volumeDb: 0, rowDb: {}, rowMute: {}, rowSolo: [] },
    mutation: { listen: 'off', withSession: false },
    ...over,
  } as unknown as AppState;
}
const muted = (s: AppState) => Object.fromEntries(sessionParts(s).map((p) => [p.key, p.track.muted]));

describe('mute and solo', () => {
  it('plays everything by default', () => {
    expect(muted(fakeState())).toMatchObject({ melody: false, chords: false, bass: false, b808: false });
  });
  it('mute silences only that part', () => {
    expect(muted(fakeState({ mix: { melody: true, chords: false, bass: true, b808: true, drums: true } }))).toMatchObject({ melody: false, chords: true, bass: false, b808: false });
  });
  it('solo silences everything else, including all melody layers', () => {
    const m = muted(fakeState({ solo: ['b808'] }));
    expect(m).toMatchObject({ melody: true, counter: true, answer: true, chords: true, bass: true, b808: false });
  });
  it('several solos play together; mute still wins over solo', () => {
    const m = muted(fakeState({ solo: ['melody', 'bass'], mix: { melody: true, chords: true, bass: false, b808: true, drums: true } }));
    expect(m).toMatchObject({ melody: false, chords: true, bass: true, b808: true });
  });
  it('loop length ignores silent parts', () => {
    const parts = sessionParts(fakeState({ solo: ['b808'] }));
    expect(sessionLoopBeats(parts, 16)).toBe(8);
  });
});
