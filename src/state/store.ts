import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Note } from '../music/types';
import { cloneNotes, uid } from '../music/types';
import { type MelodyParams, DEFAULT_MELODY_PARAMS } from '../music/melodyGenerator';
import { beatsPerBar } from '../music/theory';
import { changeKey, fitToScale } from '../music/edit';
import { type BassStyle, type Chord, type ChordParams, DEFAULT_CHORD_PARAMS, harmonyScale } from '../music/chords';
import { type Pattern808Params, DEFAULT_808_PARAMS } from '../music/pattern808';
import { type Sound808, styleSound } from '../audio/bass808';
import { FACTORY_PATCHES, type SynthPatch } from '../audio/patch';
import { setCustomPatches } from '../audio/voices';
import type { BitDepth } from '../audio/wav';
import type { VoiceId } from '../audio/voices';
import { defaultSong, type SongSection } from '../music/song';
import { DRUM_IDS, emptyPattern, presetPattern, type DrumId, type DrumKitId, type DrumPattern } from '../music/drums';
import { APP_SLUG } from '../config';
import type { ThemeId } from '../themes';
import type { DrumMap, VelocityCurve } from '../music/midiIn';

export type SectionId = 'home' | 'roulette' | 'soundlab' | 'mutation' | 'lab808' | 'drums' | 'chords' | 'projects' | 'settings';

export type LayerId = 'main' | 'counter' | 'variation';

export interface Layer {
  notes: Note[];
  voice: VoiceId;
  volumeDb: number;
  muted: boolean;
}

export interface HistoryEntry {
  id: string;
  label: string;
  createdAt: number;
  seed: number;
  params: MelodyParams;
  notes: Note[];
  lengthBeats: number;
}

type Layers = Record<LayerId, Layer>;

export interface RouletteState {
  params: MelodyParams;
  layers: Layers;
  activeLayer: LayerId;
  lengthBeats: number;
  grid: number; // beats
  history: HistoryEntry[];
  /** Generate melodies over the Chord Explorer progression. */
  followChords: boolean;
}

export interface ChordFavorite {
  id: string;
  name: string;
  createdAt: number;
  params: ChordParams;
  progression: Chord[];
}

export type ChordRhythm = 'block' | 'stabs' | 'arp';

export interface ChordsState {
  params: ChordParams;
  progression: Chord[];
  rhythm: ChordRhythm;
  voice: VoiceId;
  volumeDb: number;
  bass: Note[];
  bassStyle: BassStyle;
  bassVoice: VoiceId;
  bassVolumeDb: number;
  favorites: ChordFavorite[];
}

export interface Lab808State {
  params: Pattern808Params;
  sound: Sound808;
  notes: Note[];
  lengthBeats: number;
  followChords: boolean;
}

export interface DrumsState {
  pattern: DrumPattern;
  kit: DrumKitId;
  style: string;
  swing: number;
  busy: number;
  volumeDb: number;
  rowDb: Record<DrumId, number>;
  rowMute: Record<DrumId, boolean>;
  rowSolo: DrumId[];
}

export interface SoundLabState {
  patch: SynthPatch;
  userPatches: SynthPatch[];
  keyboardOctave: number;
  renderNote: number;
  renderChord: 'note' | 'minor' | 'major' | 'power';
  renderSeconds: number;
}

export interface MutationState {
  original: Note[];
  originalLength: number;
  mutated: Note[];
  mutatedLength: number;
  source: string;
  intensity: number;
  listen: 'off' | 'A' | 'B';
  /** Play the comparison along with the rest of the session (otherwise solo). */
  withSession: boolean;
  voice: VoiceId;
  steps: string[]; // applied mutation names, for the "recipe" line
  history: { notes: Note[]; lengthBeats: number; steps: string[] }[];
}

export interface AudioExportSettings {
  sampleRate: number;
  bitDepth: BitDepth;
  repeats: number;
  tail: boolean;
  normalize: boolean;
}

/** Which parts the global transport plays together. */
export type MixKey = keyof MixState;
/** Solo works on module groups and on the individual melody layers. */
export type SoloKey = MixKey | 'counter' | 'answer';

export interface MixState {
  melody: boolean;
  chords: boolean;
  bass: boolean;
  b808: boolean;
  drums: boolean;
}

export interface SettingsState {
  defaultVelocity: number;
  previewOnEdit: boolean;
  midiFilePrefix: string;
  showNoteNames: boolean;
  /** Look of the app (see src/themes.ts). */
  theme: ThemeId;
  /** Click one bar (1, 2, 3, 4) before recording starts. */
  countIn: boolean;
  /** USB / Bluetooth MIDI keyboard. */
  midiIn: MidiInSettings;
}

export interface MidiInSettings {
  /** Connect automatically when the app opens (the browser remembers the permission). */
  enabled: boolean;
  /** 'all' or one keyboard's id. */
  device: string;
  velocity: VelocityCurve;
  /** Octave shift for melody notes (drums ignore it). */
  octave: number;
  drumMap: DrumMap;
  /** Notes on MIDI channel 10 (pad controllers) always play drums, on any page. */
  ch10Drums: boolean;
  /** Record snap in beats: 0 = off, 0.25 = 1/16, 0.5 = 1/8. */
  quantize: number;
}

export const DEFAULT_MIDI_IN: MidiInSettings = { enabled: false, device: 'all', velocity: 'played', octave: 0, drumMap: 'gm', ch10Drums: true, quantize: 0.25 };

/** Everything Undo can put back: the music in every tool (not volumes, settings or knob positions). */
export interface Snapshot {
  label: string;
  root: number;
  scaleId: string;
  roulette: { layers: Layers; lengthBeats: number };
  chords: Pick<ChordsState, 'progression' | 'bass' | 'rhythm' | 'voice' | 'bassVoice'>;
  lab808: Pick<Lab808State, 'notes' | 'lengthBeats' | 'sound'>;
  drums: Pick<DrumsState, 'pattern' | 'kit' | 'swing'>;
  mutation: Pick<MutationState, 'original' | 'originalLength' | 'mutated' | 'mutatedLength' | 'steps' | 'source'>;
  song: SongSection[];
}

export type TakeModule = 'melody' | 'chords' | 'b808' | 'drums';
/** A saved version of one tool's idea, for the version strip. */
export interface Take {
  id: string;
  module: TakeModule;
  label: string;
  createdAt: number;
  pinned: boolean;
  data: Record<string, unknown>;
}

export interface AppState {
  section: SectionId;
  bpm: number;
  masterDb: number;
  metronome: boolean;
  root: number;
  scaleId: string;
  timeSig: [number, number];
  roulette: RouletteState;
  chords: ChordsState;
  lab808: Lab808State;
  drums: DrumsState;
  mix: MixState;
  /** Soloed parts (session only). When any are soloed, only those play. */
  solo: SoloKey[];
  /** Song arrangement (sections of the loop). */
  song: SongSection[];
  /** When on, the transport plays and exports the whole arrangement instead of the loop. */
  songMode: boolean;
  /** The project open right now (autosaved), or null for an unsaved session. */
  project: { id: string; name: string } | null;
  soundLab: SoundLabState;
  mutation: MutationState;
  audioExport: AudioExportSettings;
  settings: SettingsState;
  /** Notes handed from one tool to another (e.g. Roulette → Mutation). */
  shared: { melody: Note[] | null; from: string | null; lengthBeats: number };
  undoStack: Snapshot[];
  redoStack: Snapshot[];
  takes: Take[];

  setSection: (s: SectionId) => void;
  setBpm: (bpm: number) => void;
  setMasterDb: (db: number) => void;
  setMetronome: (on: boolean) => void;
  setKey: (root: number, scaleId: string) => void;
  setTimeSig: (ts: [number, number]) => void;
  setParams: (p: Partial<MelodyParams>) => void;
  setActiveLayer: (l: LayerId) => void;
  setGrid: (g: number) => void;
  updateLayer: (l: LayerId, patch: Partial<Layer>) => void;
  /** Replace notes of a layer, recording an undo step. */
  commitNotes: (l: LayerId, notes: Note[], lengthBeats?: number) => void;
  pushHistory: (e: HistoryEntry) => void;
  clearHistory: () => void;
  undo: () => void;
  redo: () => void;
  /** Save the tool's current idea as a version (keeps the last 10 plus starred ones). */
  addTake: (module: TakeModule, label: string) => void;
  restoreTake: (id: string) => void;
  togglePinTake: (id: string) => void;
  deleteTake: (id: string) => void;
  renameTake: (id: string, label: string) => void;
  setSettings: (p: Partial<SettingsState>) => void;
  setChords: (p: Partial<ChordsState>) => void;
  setChordParams: (p: Partial<ChordParams>) => void;
  set808: (p: Partial<Lab808State>) => void;
  set808Params: (p: Partial<Pattern808Params>) => void;
  set808Sound: (p: Partial<Sound808>) => void;
  setDrums: (p: Partial<DrumsState>) => void;
  setMix: (p: Partial<MixState>) => void;
  toggleSolo: (k: SoloKey) => void;
  setSong: (song: SongSection[]) => void;
  setSongMode: (on: boolean) => void;
  setProject: (p: { id: string; name: string } | null) => void;
  /** Replace the session with a saved project's data. */
  loadProjectData: (data: Partial<ProjectData>) => void;
  /** Empty session (keeps settings, sounds and favorites). */
  newSession: () => void;
  clearSolo: () => void;
  /** Empty every Melody Roulette layer (undoable with Ctrl+Z). */
  clearMelody: () => void;
  setSoundLab: (p: Partial<SoundLabState>) => void;
  setPatch: (p: SynthPatch) => void;
  setMutation: (p: Partial<MutationState>) => void;
  setAudioExport: (p: Partial<AudioExportSettings>) => void;
  shareMelody: (notes: Note[], from: string, lengthBeats: number) => void;
  resetAll: () => void;
}

const emptyLayers = (): Layers => ({
  main: { notes: [], voice: 'grandPiano', volumeDb: 0, muted: false },
  counter: { notes: [], voice: 'analogSynth', volumeDb: -3, muted: false },
  variation: { notes: [], voice: 'pluck', volumeDb: 0, muted: true },
});

const initialData = () => ({
  section: 'home' as SectionId,
  bpm: 140,
  masterDb: -6,
  metronome: false,
  root: DEFAULT_MELODY_PARAMS.root,
  scaleId: DEFAULT_MELODY_PARAMS.scaleId,
  timeSig: [4, 4] as [number, number],
  roulette: {
    params: { ...DEFAULT_MELODY_PARAMS },
    layers: emptyLayers(),
    activeLayer: 'main' as LayerId,
    lengthBeats: DEFAULT_MELODY_PARAMS.bars * 4,
    grid: 0.25,
    history: [] as HistoryEntry[],
    followChords: true,
  },
  chords: {
    params: { ...DEFAULT_CHORD_PARAMS },
    progression: [] as Chord[],
    rhythm: 'block' as ChordRhythm,
    voice: 'grandPiano' as VoiceId,
    volumeDb: -2,
    bass: [] as Note[],
    bassStyle: 'trap' as BassStyle,
    bassVoice: 'subBass' as VoiceId,
    bassVolumeDb: 0,
    favorites: [] as ChordFavorite[],
  },
  lab808: {
    params: { ...DEFAULT_808_PARAMS },
    sound: styleSound(DEFAULT_808_PARAMS.style),
    notes: [] as Note[],
    lengthBeats: DEFAULT_808_PARAMS.bars * 4,
    followChords: false,
  },
  drums: {
    pattern: presetPattern('trap', 2),
    kit: 'trap' as DrumKitId,
    style: 'trap',
    swing: 0,
    busy: 0.5,
    volumeDb: -2,
    rowDb: Object.fromEntries(DRUM_IDS.map((id) => [id, 0])) as Record<DrumId, number>,
    rowMute: Object.fromEntries(DRUM_IDS.map((id) => [id, false])) as Record<DrumId, boolean>,
    rowSolo: [] as DrumId[],
  },
  mix: { melody: true, chords: true, bass: true, b808: true, drums: true },
  solo: [] as SoloKey[],
  song: defaultSong(),
  songMode: false,
  project: null as { id: string; name: string } | null,
  soundLab: {
    patch: { ...FACTORY_PATCHES[0] },
    userPatches: [] as SynthPatch[],
    keyboardOctave: 3,
    renderNote: 45,
    renderChord: 'note' as const,
    renderSeconds: 1.5,
  },
  mutation: {
    original: [] as Note[],
    originalLength: 16,
    mutated: [] as Note[],
    mutatedLength: 16,
    source: '',
    intensity: 0.5,
    listen: 'off' as const,
    withSession: false,
    voice: 'grandPiano' as VoiceId,
    steps: [] as string[],
    history: [] as { notes: Note[]; lengthBeats: number; steps: string[] }[],
  },
  audioExport: { sampleRate: 48000, bitDepth: 24 as BitDepth, repeats: 1, tail: true, normalize: true },
  settings: { defaultVelocity: 0.8, previewOnEdit: true, midiFilePrefix: APP_SLUG, showNoteNames: true, theme: 'neon' as ThemeId, countIn: true, midiIn: DEFAULT_MIDI_IN },
  shared: { melody: null, from: null, lengthBeats: 16 },
  undoStack: [] as Snapshot[],
  redoStack: [] as Snapshot[],
  takes: [] as Take[],
});

const MAX_UNDO = 100;
const MAX_TAKES = 10;
let restoring = false;

function takeSnapshot(s: AppState, label: string): Snapshot {
  const { progression, bass, rhythm, voice, bassVoice } = s.chords;
  const { notes, lengthBeats, sound } = s.lab808;
  const { original, originalLength, mutated, mutatedLength, steps, source } = s.mutation;
  return {
    label,
    root: s.root,
    scaleId: s.scaleId,
    roulette: { layers: s.roulette.layers, lengthBeats: s.roulette.lengthBeats },
    chords: { progression, bass, rhythm, voice, bassVoice },
    lab808: { notes, lengthBeats, sound },
    drums: { pattern: s.drums.pattern, kit: s.drums.kit, swing: s.drums.swing },
    mutation: { original, originalLength, mutated, mutatedLength, steps, source },
    song: s.song,
  };
}

function applySnapshot(s: AppState, snap: Snapshot): Partial<AppState> {
  return {
    root: snap.root,
    scaleId: snap.scaleId,
    roulette: { ...s.roulette, ...snap.roulette, params: { ...s.roulette.params, root: snap.root, scaleId: snap.scaleId } },
    chords: { ...s.chords, ...snap.chords },
    lab808: { ...s.lab808, ...snap.lab808 },
    drums: { ...s.drums, ...(snap.drums ?? {}) },
    mutation: { ...s.mutation, ...snap.mutation },
    song: snap.song,
  };
}

function takeData(s: AppState, module: TakeModule): Record<string, unknown> {
  if (module === 'melody') return { layers: s.roulette.layers, lengthBeats: s.roulette.lengthBeats, params: s.roulette.params, root: s.root, scaleId: s.scaleId };
  if (module === 'drums') return { pattern: s.drums.pattern, kit: s.drums.kit, swing: s.drums.swing, style: s.drums.style };
  if (module === 'chords') return { progression: s.chords.progression, bass: s.chords.bass, rhythm: s.chords.rhythm, params: s.chords.params };
  return { notes: s.lab808.notes, lengthBeats: s.lab808.lengthBeats, sound: s.lab808.sound, params: s.lab808.params };
}

/** Which tool a change touched, for the Undo button's label. */
function changeLabel(a: AppState, b: AppState): string | null {
  if (a.root !== b.root || a.scaleId !== b.scaleId) return 'Key change';
  if (a.roulette.layers !== b.roulette.layers || a.roulette.lengthBeats !== b.roulette.lengthBeats) return 'Melody';
  if (a.chords.progression !== b.chords.progression || a.chords.rhythm !== b.chords.rhythm || a.chords.voice !== b.chords.voice) return 'Chords';
  if (a.chords.bass !== b.chords.bass || a.chords.bassVoice !== b.chords.bassVoice) return 'Bass';
  if (a.lab808.notes !== b.lab808.notes || a.lab808.lengthBeats !== b.lab808.lengthBeats || a.lab808.sound !== b.lab808.sound) return '808';
  if (a.drums.pattern !== b.drums.pattern || a.drums.kit !== b.drums.kit || a.drums.swing !== b.drums.swing) return 'Drums';
  if (a.mutation.original !== b.mutation.original || a.mutation.mutated !== b.mutation.mutated) return 'Mutation';
  if (a.song !== b.song) return 'Song arrangement';
  return null;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...initialData(),

      setSection: (section) => set({ section }),
      setBpm: (bpm) => set({ bpm: Math.max(40, Math.min(240, Math.round(bpm))) }),
      setMasterDb: (masterDb) => set({ masterDb }),
      setMetronome: (metronome) => set({ metronome }),
      // Changing key moves the current melodies with it (shape kept, notes snapped into the new scale).
      setKey: (root, scaleId) =>
        set((s) => {
          const move = (notes: Note[]) => fitToScale(changeKey(notes, s.root, root), root, scaleId);
          const layers = Object.fromEntries(
            Object.entries(s.roulette.layers).map(([k, l]) => [k, { ...l, notes: move(l.notes) }]),
          ) as Layers;
          const move808 = (notes: Note[]) => fitToScale(changeKey(notes, s.root, root), root, scaleId);
          const hs = harmonyScale(scaleId);
          const progression = s.chords.progression.map((c) => ({
            ...c,
            keyRoot: root,
            harmonyScaleId: c.borrowed ? c.harmonyScaleId : hs,
          }));
          return {
            root,
            scaleId,
            chords: { ...s.chords, progression, bass: changeKey(s.chords.bass, s.root, root), params: { ...s.chords.params, root, scaleId } },
            lab808: { ...s.lab808, notes: move808(s.lab808.notes), params: { ...s.lab808.params, root, scaleId } },
            roulette: { ...s.roulette, layers, params: { ...s.roulette.params, root, scaleId } },
          };
        }),
      setTimeSig: (timeSig) =>
        set((s) => {
          const bpb = beatsPerBar(timeSig);
          return {
            timeSig,
            roulette: {
              ...s.roulette,
              params: { ...s.roulette.params, beatsPerBar: bpb },
              lengthBeats: s.roulette.params.bars * bpb,
            },
          };
        }),
      setParams: (p) => set((s) => ({ roulette: { ...s.roulette, params: { ...s.roulette.params, ...p } } })),
      setActiveLayer: (activeLayer) => set((s) => ({ roulette: { ...s.roulette, activeLayer } })),
      setGrid: (grid) => set((s) => ({ roulette: { ...s.roulette, grid } })),
      updateLayer: (l, patch) =>
        set((s) => ({
          roulette: { ...s.roulette, layers: { ...s.roulette.layers, [l]: { ...s.roulette.layers[l], ...patch } } },
        })),
      commitNotes: (l, notes, lengthBeats) => {
        const s = get();
        set({
          roulette: {
            ...s.roulette,
            lengthBeats: lengthBeats ?? s.roulette.lengthBeats,
            layers: { ...s.roulette.layers, [l]: { ...s.roulette.layers[l], notes } },
          },
        });
      },
      pushHistory: (e) => set((s) => ({ roulette: { ...s.roulette, history: [e, ...s.roulette.history].slice(0, 40) } })),
      clearHistory: () => set((s) => ({ roulette: { ...s.roulette, history: [] } })),
      undo: () => {
        const s = get();
        const prev = s.undoStack[s.undoStack.length - 1];
        if (!prev) return;
        restoring = true;
        set({ ...applySnapshot(s, prev), undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, takeSnapshot(s, prev.label)].slice(-MAX_UNDO) });
        restoring = false;
      },
      redo: () => {
        const s = get();
        const next = s.redoStack[s.redoStack.length - 1];
        if (!next) return;
        restoring = true;
        set({ ...applySnapshot(s, next), redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, takeSnapshot(s, next.label)].slice(-MAX_UNDO) });
        restoring = false;
      },
      addTake: (module, label) =>
        set((s) => {
          const take: Take = { id: uid('take'), module, label, createdAt: Date.now(), pinned: false, data: takeData(s, module) };
          const mine = [take, ...s.takes.filter((t) => t.module === module)];
          const keep = new Set([...mine.filter((t) => !t.pinned).slice(0, MAX_TAKES), ...mine.filter((t) => t.pinned).slice(0, 30)].map((t) => t.id));
          return { takes: [...mine.filter((t) => keep.has(t.id)), ...s.takes.filter((t) => t.module !== module)] };
        }),
      restoreTake: (id) =>
        set((s) => {
          const t = s.takes.find((x) => x.id === id);
          if (!t) return {};
          const d = t.data as never as Record<string, never>;
          if (t.module === 'melody') return { root: d.root ?? s.root, scaleId: d.scaleId ?? s.scaleId, roulette: { ...s.roulette, layers: d.layers, lengthBeats: d.lengthBeats, params: d.params } };
          if (t.module === 'drums') return { drums: { ...s.drums, pattern: d.pattern, kit: d.kit, swing: d.swing, style: d.style ?? s.drums.style } };
          if (t.module === 'chords') return { chords: { ...s.chords, progression: d.progression, bass: d.bass, rhythm: d.rhythm, params: d.params } };
          return { lab808: { ...s.lab808, notes: d.notes, lengthBeats: d.lengthBeats, sound: d.sound, params: d.params } };
        }),
      togglePinTake: (id) => set((s) => ({ takes: s.takes.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)) })),
      deleteTake: (id) => set((s) => ({ takes: s.takes.filter((t) => t.id !== id) })),
      renameTake: (id, label) => set((s) => ({ takes: s.takes.map((t) => (t.id === id && label.trim() ? { ...t, label: label.trim().slice(0, 60) } : t)) })),
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      setChords: (p) => set((s) => ({ chords: { ...s.chords, ...p } })),
      setChordParams: (p) => set((s) => ({ chords: { ...s.chords, params: { ...s.chords.params, ...p } } })),
      set808: (p) => set((s) => ({ lab808: { ...s.lab808, ...p } })),
      set808Params: (p) => set((s) => ({ lab808: { ...s.lab808, params: { ...s.lab808.params, ...p } } })),
      setDrums: (p) => set((s) => ({ drums: { ...s.drums, ...p } })),
      set808Sound: (p) => set((s) => ({ lab808: { ...s.lab808, sound: { ...s.lab808.sound, ...p } } })),
      setMix: (p) => set((s) => ({ mix: { ...s.mix, ...p } })),
      toggleSolo: (k) => set((s) => ({ solo: s.solo.includes(k) ? s.solo.filter((x) => x !== k) : [...s.solo, k] })),
      clearSolo: () => set({ solo: [] }),
      setSong: (song) => set({ song }),
      setSongMode: (songMode) => set({ songMode }),
      setProject: (project) => set({ project }),
      loadProjectData: (data) =>
        set((s) => {
          const fresh = initialData();
          const patches = data.patches ?? [];
          const known = new Set(s.soundLab.userPatches.map((p) => p.id));
          return {
            bpm: data.bpm ?? fresh.bpm,
            root: data.root ?? fresh.root,
            scaleId: data.scaleId ?? fresh.scaleId,
            timeSig: data.timeSig ?? fresh.timeSig,
            roulette: { ...fresh.roulette, ...(data.roulette ?? {}), params: { ...fresh.roulette.params, ...(data.roulette?.params ?? {}) }, history: s.roulette.history },
            chords: { ...fresh.chords, ...(data.chords ?? {}), favorites: s.chords.favorites },
            lab808: { ...fresh.lab808, ...(data.lab808 ?? {}) },
            drums: { ...fresh.drums, ...(data.drums ?? {}) },
            mix: { ...fresh.mix, ...(data.mix ?? {}) },
            song: data.song?.length ? data.song : defaultSong(),
            mutation: { ...fresh.mutation, ...(data.mutation ?? {}), listen: 'off' as const },
            soundLab: { ...s.soundLab, userPatches: [...s.soundLab.userPatches, ...patches.filter((p) => !known.has(p.id))] },
            solo: [],
            songMode: false,
            undoStack: [],
            redoStack: [],
          };
        }),
      newSession: () =>
        set((s) => {
          const fresh = initialData();
          return {
            roulette: { ...fresh.roulette, params: s.roulette.params, history: s.roulette.history },
            chords: { ...fresh.chords, params: s.chords.params, favorites: s.chords.favorites },
            lab808: { ...fresh.lab808, params: s.lab808.params, sound: s.lab808.sound },
            drums: { ...s.drums, pattern: emptyPattern(s.drums.pattern.bars, s.drums.pattern.stepsPerBar) },
            mix: fresh.mix,
            song: defaultSong(),
            mutation: fresh.mutation,
            solo: [],
            songMode: false,
            project: null,
            undoStack: [],
            redoStack: [],
          };
        }),
      clearMelody: () =>
        set((s) => {
          const l = s.roulette.layers;
          return {
            roulette: { ...s.roulette, layers: { main: { ...l.main, notes: [] }, counter: { ...l.counter, notes: [] }, variation: { ...l.variation, notes: [] } } },
          };
        }),
      setSoundLab: (p) => set((s) => ({ soundLab: { ...s.soundLab, ...p } })),
      setPatch: (patch) => set((s) => ({ soundLab: { ...s.soundLab, patch } })),
      setMutation: (p) => set((s) => ({ mutation: { ...s.mutation, ...p } })),
      setAudioExport: (p) => set((s) => ({ audioExport: { ...s.audioExport, ...p } })),
      shareMelody: (notes, from, lengthBeats) => set({ shared: { melody: cloneNotes(notes), from, lengthBeats } }),
      resetAll: () => set({ ...initialData() }),
    }),
    {
      name: `${APP_SLUG}-state-v1`,
      version: 4,
      // v2: the melody starts on Grand Piano instead of Dark Bell.
      migrate: (persisted, version) => {
        const st = persisted as Partial<AppState>;
        if (version < 2 && st.roulette?.layers?.main?.voice === 'darkBell') st.roulette.layers.main.voice = 'grandPiano';
        // v4: structured melody mode is the default, and melodies follow the chords when there are some.
        if (version < 4 && st.roulette) {
          st.roulette.params = { ...st.roulette.params, mode: 'structured' };
          st.roulette.followChords = true;
        }
        return st as AppState;
      },
      // New state slices (chords, 808, mix) get their defaults when missing from older saves.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        return {
          ...current,
          ...p,
          roulette: { ...current.roulette, ...(p.roulette ?? {}), params: { ...current.roulette.params, ...(p.roulette?.params ?? {}) } },
          chords: { ...current.chords, ...(p.chords ?? {}), params: { ...current.chords.params, ...(p.chords?.params ?? {}) } },
          lab808: {
            ...current.lab808,
            ...(p.lab808 ?? {}),
            params: { ...current.lab808.params, ...(p.lab808?.params ?? {}) },
            sound: { ...current.lab808.sound, ...(p.lab808?.sound ?? {}) },
          },
          drums: { ...current.drums, ...(p.drums ?? {}) },
          mix: { ...current.mix, ...(p.mix ?? {}) },
          song: p.song?.length ? p.song : current.song,
          soundLab: { ...current.soundLab, ...(p.soundLab ?? {}) },
          mutation: { ...current.mutation, ...(p.mutation ?? {}) },
          audioExport: { ...current.audioExport, ...(p.audioExport ?? {}) },
          settings: { ...current.settings, ...(p.settings ?? {}), midiIn: { ...current.settings.midiIn, ...(p.settings?.midiIn ?? {}) } },
        };
      },
      // Undo stacks are session-only; everything else survives a reload.
      partialize: (s) => ({
        section: s.section,
        bpm: s.bpm,
        masterDb: s.masterDb,
        metronome: s.metronome,
        root: s.root,
        scaleId: s.scaleId,
        timeSig: s.timeSig,
        roulette: s.roulette,
        chords: s.chords,
        lab808: s.lab808,
        drums: s.drums,
        mix: s.mix,
        song: s.song,
        project: s.project,
        soundLab: s.soundLab,
        mutation: { ...s.mutation, listen: 'off' as MutationState['listen'] },
        audioExport: s.audioExport,
        settings: s.settings,
        shared: s.shared,
        takes: s.takes,
      }),
    },
  ),
);

// Sound Lab sounds are playable on any track: keep the voice registry in sync.
setCustomPatches(useStore.getState().soundLab.userPatches);
useStore.subscribe((st, prev) => {
  if (st.soundLab.userPatches !== prev.soundLab.userPatches) setCustomPatches(st.soundLab.userPatches);
});

/** What a saved project holds. Sounds it uses travel with it. */
export interface ProjectData {
  bpm: number;
  root: number;
  scaleId: string;
  timeSig: [number, number];
  roulette: Omit<RouletteState, 'history'>;
  chords: Omit<ChordsState, 'favorites'>;
  lab808: Lab808State;
  drums: DrumsState;
  mix: MixState;
  song: SongSection[];
  mutation: MutationState;
  patches: SynthPatch[];
}

export function projectData(s: AppState): ProjectData {
  const { history: _h, ...roulette } = s.roulette;
  const { favorites: _f, ...chords } = s.chords;
  const voices = new Set<string>([s.roulette.layers.main.voice, s.roulette.layers.counter.voice, s.roulette.layers.variation.voice, s.chords.voice, s.chords.bassVoice, s.mutation.voice]);
  return {
    bpm: s.bpm,
    root: s.root,
    scaleId: s.scaleId,
    timeSig: s.timeSig,
    roulette,
    chords,
    lab808: s.lab808,
    drums: s.drums,
    mix: s.mix,
    song: s.song,
    mutation: { ...s.mutation, listen: 'off' },
    patches: s.soundLab.userPatches.filter((p) => voices.has(`custom:${p.id}`)),
  };
}

// Automatic undo: every change to the music records the state before it. Quick
// bursts (dragging a note or a slider) count as one step.
let lastChange = 0;
useStore.subscribe((st, prev) => {
  if (restoring) return;
  // Opening a project or starting fresh resets the stacks: don't record across that.
  if (st.undoStack !== prev.undoStack || st.redoStack !== prev.redoStack) return;
  const label = changeLabel(st, prev);
  if (!label) return;
  const now = Date.now();
  const burst = now - lastChange < 700 && prev.undoStack[prev.undoStack.length - 1]?.label === label;
  lastChange = now;
  if (burst) return;
  useStore.setState({ undoStack: [...prev.undoStack, takeSnapshot(prev, label)].slice(-MAX_UNDO), redoStack: [] });
});
