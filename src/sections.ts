import type { SectionId } from './state/store';
import { Icon } from './components/Icons';

export interface SectionDef {
  id: SectionId;
  name: string;
  short: string;
  icon: () => React.JSX.Element;
  blurb: string;
  /** Build step in which the tool arrives. 1 = available now. */
  step: number;
}

export const SECTIONS: SectionDef[] = [
  { id: 'home', name: 'Dashboard', short: 'Home', icon: Icon.home, blurb: 'Start here.', step: 1 },
  { id: 'roulette', name: 'Melody Roulette', short: 'Roulette', icon: Icon.dice, blurb: 'Spin up melodies by key, scale and mood, then edit them in the piano roll and export MIDI.', step: 1 },
  { id: 'chords', name: 'Chord Explorer', short: 'Chords', icon: Icon.chords, blurb: 'Mood-driven chord progressions with voicings, inversions, extensions, plus fitting melodies and basslines.', step: 1 },
  { id: 'lab808', name: '808 Laboratory', short: '808 Lab', icon: Icon.bass, blurb: 'A step sequencer for 808s with slides, glides, distortion and seven 808 styles.', step: 1 },
  { id: 'drums', name: 'Drum Machine', short: 'Drums', icon: Icon.drums, blurb: 'Tap beats on big pads or click them into a step grid. Trap, drill, boom bap and lo-fi kits and grooves, hi-hat rolls and swing.', step: 1 },
  { id: 'soundlab', name: 'Sound Lab', short: 'Sound Lab', icon: Icon.wave, blurb: 'Real-time synth design with presets, a randomiser, a playable keyboard and WAV export.', step: 1 },
  { id: 'mutation', name: 'Melody Mutation', short: 'Mutation', icon: Icon.dna, blurb: 'Reverse, invert, darken, simplify or scramble a melody while always keeping the original.', step: 1 },
  { id: 'projects', name: 'My Projects', short: 'Projects', icon: Icon.folder, blurb: 'Save and reopen projects in your browser, mix the tracks, arrange a full song and export it as MIDI or WAV.', step: 1 },
  { id: 'settings', name: 'Settings', short: 'Settings', icon: Icon.gear, blurb: 'Preferences.', step: 1 },
];

export function getSection(id: SectionId): SectionDef {
  return SECTIONS.find((s) => s.id === id) ?? SECTIONS[0];
}
