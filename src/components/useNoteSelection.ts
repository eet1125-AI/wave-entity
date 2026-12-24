import { useMemo, useState } from 'react';
import type { Note } from '../music/types';
import { duplicateNotes, moveNotes, type GroupBounds } from '../music/noteGroup';

interface Options extends GroupBounds {
  notes: Note[];
  beatsPerBar: number;
  onCommit: (notes: Note[]) => void;
  /** Told about every change to the selection. */
  onSelect?: (ids: Set<string>) => void;
}

/** The selected notes of an editor, and everything the buttons and keys do to them. */
export function useNoteSelection({ notes, beatsPerBar, onCommit, onSelect, ...bounds }: Options) {
  const [picked, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  // Notes can disappear under the selection (undo, another layer), so only count the ones still here.
  const selected = useMemo(() => new Set(notes.filter((n) => picked.has(n.id)).map((n) => n.id)), [notes, picked]);

  const select = (ids: Iterable<string>) => {
    setMessage('');
    const next = new Set(ids);
    setSelected(next);
    onSelect?.(next);
  };
  const selectAll = () => select(notes.map((n) => n.id));
  const toggle = (id: string, base = selected) => {
    const next = new Set(base);
    if (!next.delete(id)) next.add(id);
    select(next);
  };
  const remove = () => {
    onCommit(notes.filter((n) => !selected.has(n.id)));
    select([]);
  };
  const duplicate = () => {
    const copies = duplicateNotes(notes, selected, beatsPerBar, bounds);
    if (!copies.length) return setMessage('No room to duplicate: the loop ends here. Make it longer first.');
    onCommit([...notes, ...copies]);
    select(copies.map((c) => c.id));
  };
  const nudge = (dBeat: number, dPitch: number) => {
    const moved = moveNotes(notes, selected, dBeat, dPitch, bounds);
    if (moved !== notes) onCommit(moved);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (mod && key === 'a') return run(selectAll);
    if (!selected.size) return;
    if (key === 'escape') select([]);
    else if (key === 'delete' || key === 'backspace') run(remove);
    else if (mod && key === 'd') run(duplicate);
    else if (key === 'arrowup') run(() => nudge(0, e.shiftKey ? 12 : 1));
    else if (key === 'arrowdown') run(() => nudge(0, e.shiftKey ? -12 : -1));
    else if (key === 'arrowleft') run(() => nudge(-bounds.grid, 0));
    else if (key === 'arrowright') run(() => nudge(bounds.grid, 0));
  };

  return { selected, select, toggle, selectAll, remove, duplicate, onKeyDown, message };
}
