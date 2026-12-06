import { projectData, useStore, type AppState } from './store';
import { putProject, getProject } from './projects';
import { keyLabel } from '../music/theory';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
let status: SaveStatus = 'idle';
const listeners = new Set<() => void>();
export const getSaveStatus = () => status;
export const onSaveStatus = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const setStatus = (s: SaveStatus) => {
  status = s;
  listeners.forEach((f) => f());
};

export function projectSummary(s: AppState): string {
  const parts = [
    s.roulette.layers.main.notes.length && 'Melody',
    s.roulette.layers.counter.notes.length && 'Counter',
    s.roulette.layers.variation.notes.length && 'Answer',
    s.chords.progression.length && 'Chords',
    s.chords.bass.length && 'Bass',
    s.lab808.notes.length && '808',
  ].filter(Boolean);
  return `${keyLabel(s.root, s.scaleId)} · ${s.bpm} BPM · ${parts.length ? parts.join(', ') : 'empty'}`;
}

/** Write the open project now. */
export async function saveNow(): Promise<void> {
  const s = useStore.getState();
  if (!s.project) return;
  setStatus('saving');
  try {
    const prev = await getProject(s.project.id);
    await putProject({
      id: s.project.id,
      name: s.project.name,
      createdAt: prev?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      summary: projectSummary(s),
      data: projectData(s),
    });
    setStatus('saved');
  } catch (e) {
    console.error(e);
    setStatus('error');
  }
}

const keyOf = (s: AppState) => [s.project, s.bpm, s.root, s.scaleId, s.timeSig, s.roulette.layers, s.roulette.lengthBeats, s.roulette.params, s.chords, s.lab808, s.mix, s.song, s.mutation.original, s.mutation.mutated];

/** Autosave the open project a moment after anything in it changes. */
export function startAutosave() {
  let timer: number | undefined;
  return useStore.subscribe((st, prev) => {
    if (!st.project) return;
    const a = keyOf(st);
    const b = keyOf(prev);
    if (a.every((x, i) => x === b[i])) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(saveNow, 800);
  });
}
