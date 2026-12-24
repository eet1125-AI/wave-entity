import { useEffect, useRef, useState } from 'react';
import { DRUM_IDS, type DrumPattern } from '../music/drums';
import { allHits, cellKey, deleteHits, duplicateHits, hitsInBox, moveHits, type DrumCell } from '../music/drumGroup';

type Drag =
  | { kind: 'box'; from: DrumCell; base: DrumCell[] }
  | { kind: 'move'; from: DrumCell; cells: DrumCell[]; result: ReturnType<typeof moveHits>; moved: boolean; tap: () => void };

const NONE: DrumCell[] = [];

/** The step-grid box under a finger or the mouse (boxes carry data-drum and data-step). */
function cellUnder(e: { clientX: number; clientY: number }): DrumCell | null {
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drum]');
  const id = DRUM_IDS.find((d) => d === el?.dataset.drum);
  return el && id ? { id, step: Number(el.dataset.step) } : null;
}

/** The Drum Machine's Select tool: box-select hits, move them together, duplicate and delete. */
export function useDrumSelection(pattern: DrumPattern, active: boolean, onCommit: (p: DrumPattern) => void) {
  const [picked, setPicked] = useState<DrumCell[]>(NONE);
  const [box, setBox] = useState<[DrumCell, DrumCell] | null>(null);
  const [draft, setDraft] = useState<ReturnType<typeof moveHits> | null>(null);
  const [message, setMessage] = useState('');
  const drag = useRef<Drag | null>(null);
  // Hits can disappear under the selection (undo, Generate), so only count the ones still here.
  const cells = active ? picked.filter((c) => pattern.vel[c.id][c.step] > 0) : NONE;
  const shown = draft ?? { pattern, cells };

  const select = (next: DrumCell[]) => {
    setMessage('');
    setPicked(next);
  };
  const selectAll = () => select(allHits(pattern));
  const remove = () => {
    onCommit(deleteHits(pattern, cells));
    select(NONE);
  };
  const duplicate = () => {
    const r = duplicateHits(pattern, cells);
    if (!r.cells.length) return setMessage('No room to duplicate: the beat ends here. Pick more bars first');
    onCommit(r.pattern);
    select(r.cells);
  };
  const nudge = (dStep: number, dRow: number) => {
    const r = moveHits(pattern, cells, dStep, dRow);
    if (r.pattern !== pattern) onCommit(r.pattern);
    select(r.cells);
  };

  const onDown = (at: DrumCell, e: React.PointerEvent) => {
    const adding = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!(pattern.vel[at.id][at.step] > 0)) {
      const base = adding ? cells : NONE;
      select(base);
      setBox([at, at]);
      drag.current = { kind: 'box', from: at, base };
      return;
    }
    const has = cells.some((c) => cellKey(c) === cellKey(at));
    const toggled = has ? cells.filter((c) => cellKey(c) !== cellKey(at)) : [...cells, at];
    const group = has ? cells : adding ? toggled : [at];
    select(group);
    // A tap adds the hit to the selection or takes it out (no Shift key on a tablet).
    drag.current = { kind: 'move', from: at, cells: group, result: { pattern, cells: group }, moved: false, tap: () => select(toggled) };
  };

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    const at = d && cellUnder(e);
    if (!d || !at) return;
    if (d.kind === 'box') {
      setBox([d.from, at]);
      const hits = hitsInBox(pattern, d.from, at);
      const keys = new Set(hits.map(cellKey));
      select([...d.base.filter((c) => !keys.has(cellKey(c))), ...hits]);
      return;
    }
    d.result = moveHits(pattern, d.cells, at.step - d.from.step, DRUM_IDS.indexOf(at.id) - DRUM_IDS.indexOf(d.from.id));
    if (d.result.pattern !== pattern) d.moved = true;
    if (d.moved) setDraft(d.result);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setBox(null);
    setDraft(null);
    if (d?.kind !== 'move') return;
    if (!d.moved) return d.tap();
    if (d.result.pattern !== pattern) onCommit(d.result.pattern);
    select(d.result.cells);
  };

  const onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (mod && key === 'a') return run(selectAll);
    if (!cells.length) return;
    if (key === 'escape') select(NONE);
    else if (key === 'delete' || key === 'backspace') run(remove);
    else if (mod && key === 'd') run(duplicate);
    else if (key === 'arrowleft') run(() => nudge(-1, 0));
    else if (key === 'arrowright') run(() => nudge(1, 0));
    else if (key === 'arrowup') run(() => nudge(0, -1));
    else if (key === 'arrowdown') run(() => nudge(0, 1));
  };

  useEffect(() => {
    if (!active) return;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
    };
  });

  const selectedKeys = new Set(shown.cells.map(cellKey));
  const inBox = (c: DrumCell) => {
    if (!box) return false;
    const [a, b] = box;
    const r = [a, b, c].map((x) => DRUM_IDS.indexOf(x.id));
    return c.step >= Math.min(a.step, b.step) && c.step <= Math.max(a.step, b.step) && r[2] >= Math.min(r[0], r[1]) && r[2] <= Math.max(r[0], r[1]);
  };
  /** Extra classes for a box in the grid. */
  const cellClass = (c: DrumCell) => (active ? `${selectedKeys.has(cellKey(c)) ? 'picked' : ''} ${inBox(c) ? 'boxed' : ''}` : '');

  return { pattern: shown.pattern, count: cells.length, onDown, selectAll, duplicate, remove, cellClass, message };
}
