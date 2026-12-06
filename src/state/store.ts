import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Note } from '../music/types';
import { cloneNotes } from '../music/types';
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
import { APP_SLUG } from '../config';

export type SectionId = 'home' | 'roulette' | 'soundlab' | 'mutation' | 'lab808' | 'chords' | 'projects' | 'settings';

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
}

export interface SettingsState {
  defaultVelocity: number;
  previewOnEdit: boolean;
  midiFilePrefix: string;
  showNoteNames: boolean;
}

interface Snapshot {
  layers: Layers;
  lengthBeats: number;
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
  setSettings: (p: Partial<SettingsState>) => void;
  setChords: (p: Partial<ChordsState>) => void;
  setChordParams: (p: Partial<ChordParams>) => void;
  set808: (p: Partial<Lab808State>) => void;
  set808Params: (p: Partial<Pattern808Params>) => void;
  set808Sound: (p: Partial<Sound808>) => void;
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
  mix: { melody: true, chords: true, bass: true, b808: true },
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
  settings: { defaultVelocity: 0.8, previewOnEdit: true, midiFilePrefix: APP_SLUG, showNoteNames: true },
  shared: { melody: null, from: null, lengthBeats: 16 },
  undoStack: [] as Snapshot[],
  redoStack: [] as Snapshot[],
});

const MAX_UNDO = 60;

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
            undoStack: [...s.undoStack, { layers: s.roulette.layers, lengthBeats: s.roulette.lengthBeats }].slice(-MAX_UNDO),
            redoStack: [],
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
        const snap: Snapshot = { layers: s.roulette.layers, lengthBeats: s.roulette.lengthBeats };
        set({
          undoStack: [...s.undoStack, snap].slice(-MAX_UNDO),
          redoStack: [],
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
        set({
          undoStack: s.undoStack.slice(0, -1),
          redoStack: [...s.redoStack, { layers: s.roulette.layers, lengthBeats: s.roulette.lengthBeats }],
          roulette: { ...s.roulette, layers: prev.layers, lengthBeats: prev.lengthBeats },
        });
      },
      redo: () => {
        const s = get();
        const next = s.redoStack[s.redoStack.length - 1];
        if (!next) return;
        set({
          redoStack: s.redoStack.slice(0, -1),
          undoStack: [...s.undoStack, { layers: s.roulette.layers, lengthBeats: s.roulette.lengthBeats }],
          roulette: { ...s.roulette, layers: next.layers, lengthBeats: next.lengthBeats },
        });
      },
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      setChords: (p) => set((s) => ({ chords: { ...s.chords, ...p } })),
      setChordParams: (p) => set((s) => ({ chords: { ...s.chords, params: { ...s.chords.params, ...p } } })),
      set808: (p) => set((s) => ({ lab808: { ...s.lab808, ...p } })),
      set808Params: (p) => set((s) => ({ lab808: { ...s.lab808, params: { ...s.lab808.params, ...p } } })),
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
            undoStack: [...s.undoStack, { layers: l, lengthBeats: s.roulette.lengthBeats }].slice(-MAX_UNDO),
            redoStack: [],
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
          mix: { ...current.mix, ...(p.mix ?? {}) },
          song: p.song?.length ? p.song : current.song,
          soundLab: { ...current.soundLab, ...(p.soundLab ?? {}) },
          mutation: { ...current.mutation, ...(p.mutation ?? {}) },
          audioExport: { ...current.audioExport, ...(p.audioExport ?? {}) },
          settings: { ...current.settings, ...(p.settings ?? {}) },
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
        mix: s.mix,
        song: s.song,
        project: s.project,
        soundLab: s.soundLab,
        mutation: { ...s.mutation, listen: 'off' as MutationState['listen'] },
        audioExport: s.audioExport,
        settings: s.settings,
        shared: s.shared,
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
    mix: s.mix,
    song: s.song,
    mutation: { ...s.mutation, listen: 'off' },
    patches: s.soundLab.userPatches.filter((p) => voices.has(`custom:${p.id}`)),
  };
}
