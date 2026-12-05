import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Note } from '../music/types';
import { cloneNotes } from '../music/types';
import { type MelodyParams, DEFAULT_MELODY_PARAMS } from '../music/melodyGenerator';
import { beatsPerBar } from '../music/theory';
import { changeKey, fitToScale } from '../music/edit';
import type { VoiceId } from '../audio/voices';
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
  },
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
          return {
            root,
            scaleId,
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
      shareMelody: (notes, from, lengthBeats) => set({ shared: { melody: cloneNotes(notes), from, lengthBeats } }),
      resetAll: () => set({ ...initialData() }),
    }),
    {
      name: `${APP_SLUG}-state-v1`,
      version: 2,
      // v2: the melody starts on Grand Piano instead of Dark Bell.
      migrate: (persisted, version) => {
        const st = persisted as Partial<AppState>;
        if (version < 2 && st.roulette?.layers?.main?.voice === 'darkBell') st.roulette.layers.main.voice = 'grandPiano';
        return st as AppState;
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
        settings: s.settings,
        shared: s.shared,
      }),
    },
  ),
);
