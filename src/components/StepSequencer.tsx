import { useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../music/types';
import { uid } from '../music/types';
import { inScale, isBlackKey, noteName } from '../music/theory';
import { moveNotes, notesInBox } from '../music/noteGroup';
import { engine } from '../audio/engine';
import { EditToolSwitch, SelectionActions, type EditTool } from './SelectionTools';
import { useNoteSelection } from './useNoteSelection';

interface Props {
  notes: Note[];
  lengthBeats: number;
  beatsPerBar: number;
  root: number;
  scaleId: string;
  lowPitch: number;
  highPitch: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCommit: (notes: Note[]) => void;
  onPreview: (pitch: number) => void;
}

const STEP = 0.25;
const CELL_W = 26;
const ROW_H = 17;
const KEYS_W = 48;
const VEL_H = 46;
const SLIDE_H = 24;

interface Cell {
  step: number;
  pitch: number;
}
type Drag =
  | { kind: 'move'; from: Cell; orig: Note[]; ids: Set<string>; moved: boolean; tap: () => void }
  | { kind: 'box'; from: Cell; x0: number; y0: number; base: Set<string> }
  | { kind: 'resize'; id: string; startX: number; orig: Note[] } | { kind: 'velocity'; orig: Note[] } | null;

/** Monophonic step sequencer for 808s: one note per step, with length, velocity and slide lanes. */
export function StepSequencer({ notes, lengthBeats, beatsPerBar, root, scaleId, lowPitch, highPitch, selectedId, onSelect, onCommit, onPreview }: Props) {
  const steps = Math.round(lengthBeats / STEP);
  const stepsPerBeat = 4;
  const stepsPerBar = Math.round(beatsPerBar * 4);
  const rows = useMemo(() => {
    const r: number[] = [];
    for (let p = highPitch; p >= lowPitch; p--) r.push(p);
    return r;
  }, [lowPitch, highPitch]);
  const [tool, setTool] = useState<EditTool>('draw');
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const bounds = { lengthBeats, grid: STEP, lowPitch, highPitch };
  const sel = useNoteSelection({ notes, beatsPerBar, onCommit, ...bounds,
    // Exactly one note also opens in the inspector below the grid.
    onSelect: (ids) => onSelect(ids.size === 1 ? [...ids][0] : null) });
  const [draft, setDraft] = useState<Note[] | null>(null);
  const dragRef = useRef<Drag>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const lastLen = useRef(2);
  const shown = draft ?? notes;
  const width = steps * CELL_W;
  const height = rows.length * ROW_H;
  const yOf = (p: number) => (highPitch - p) * ROW_H;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (playRef.current) {
        playRef.current.style.display = engine.playing ? 'block' : 'none';
        if (engine.playing) playRef.current.style.transform = `translateX(${((engine.positionBeats() % lengthBeats) / STEP) * CELL_W}px)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lengthBeats]);

  const noteAtStep = (step: number) => notes.find((n) => Math.round(n.start / STEP) === step);

  const cellAt = (e: React.PointerEvent) => {
    const rect = gridRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return { step: Math.floor(x / CELL_W), pitch: highPitch - Math.floor(y / ROW_H), x, y };
  };
  const adding = (e: React.PointerEvent) => e.shiftKey || e.ctrlKey || e.metaKey;
  const switchTool = (t: EditTool) => {
    setTool(t);
    sel.select(selectedId ? [selectedId] : []);
  };

  const onCellDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const { step, pitch, x, y } = cellAt(e);
    if (step < 0 || step >= steps || pitch < lowPitch || pitch > highPitch) return;
    if (tool === 'select') {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      const base = adding(e) ? sel.selected : new Set<string>();
      sel.select(base);
      dragRef.current = { kind: 'box', from: { step, pitch }, x0: x, y0: y, base };
      return;
    }
    const existing = noteAtStep(step);
    onPreview(pitch);
    if (existing) {
      // Mono: clicking another row on an occupied step re-pitches it.
      onCommit(notes.map((n) => (n.id === existing.id ? { ...n, pitch } : n)));
      sel.select([existing.id]);
      return;
    }
    // New note: fill up to the next note or the chosen length.
    const next = notes.filter((n) => n.start > step * STEP).sort((a, b) => a.start - b.start)[0];
    const maxSteps = Math.round(((next ? next.start : lengthBeats) - step * STEP) / STEP);
    const n: Note = { id: uid(), pitch, start: step * STEP, duration: Math.max(1, Math.min(lastLen.current, maxSteps)) * STEP, velocity: 0.85 };
    onCommit(trimPrev([...notes, n], n));
    sel.select([n.id]);
  };

  // A new note cuts the previous note short so the line stays monophonic.
  const trimPrev = (all: Note[], added: Note) =>
    all.map((x) => (x.id !== added.id && x.start < added.start && x.start + x.duration > added.start && !added.slide ? { ...x, duration: added.start - x.start } : x));

  const onNoteDown = (e: React.PointerEvent, n: Note) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (tool === 'select') {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      onPreview(n.pitch);
      const before = sel.selected;
      const toggled = new Set(before);
      if (!toggled.delete(n.id)) toggled.add(n.id);
      const ids = before.has(n.id) ? before : new Set(adding(e) ? toggled : [n.id]);
      sel.select(ids);
      // A tap adds the note to the selection or takes it out (no Shift key on a tablet).
      dragRef.current = { kind: 'move', from: cellAt(e), orig: notes, ids, moved: false, tap: () => sel.select(toggled) };
      return;
    }
    sel.select([n.id]);
    onPreview(n.pitch);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.clientX > rect.right - 8) {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      dragRef.current = { kind: 'resize', id: n.id, startX: e.clientX, orig: notes };
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'move') {
      const at = cellAt(e);
      const moved = moveNotes(d.orig, d.ids, (at.step - d.from.step) * STEP, at.pitch - d.from.pitch, bounds);
      if (moved !== d.orig) d.moved = true;
      if (d.moved) setDraft(moved);
    } else if (d.kind === 'box') {
      const at = cellAt(e);
      setBox({ left: Math.min(d.x0, at.x), top: Math.min(d.y0, at.y), width: Math.abs(at.x - d.x0), height: Math.abs(at.y - d.y0) });
      sel.select([...d.base, ...notesInBox(notes, { beat: d.x0 / CELL_W * STEP, pitch: d.from.pitch }, { beat: at.x / CELL_W * STEP, pitch: at.pitch })]);
    } else if (d.kind === 'resize') {
      const dSteps = Math.round((e.clientX - d.startX) / CELL_W);
      const n = d.orig.find((x) => x.id === d.id)!;
      const next = d.orig.filter((x) => x.start > n.start).sort((a, b) => a.start - b.start)[0];
      const maxEnd = next ? next.start + (next.slide ? STEP : 0) : lengthBeats;
      const dur = Math.max(STEP, Math.min(maxEnd - n.start, n.duration + dSteps * STEP));
      setDraft(d.orig.map((x) => (x.id === d.id ? { ...x, duration: dur } : x)));
    } else if (d.kind === 'velocity') {
      applyVel(e, d.orig);
    }
  };

  const onUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setBox(null);
    if (d?.kind === 'move') {
      // The 808 plays one note at a time: moved notes go last so they win over notes already on that step.
      if (d.moved && draft) onCommit([...draft.filter((n) => !d.ids.has(n.id)), ...draft.filter((n) => d.ids.has(n.id))]);
      else d.tap();
    } else if (draft) {
      if (d?.kind === 'resize') {
        const r = draft.find((x) => x.id === d.id);
        if (r) lastLen.current = Math.round(r.duration / STEP);
      }
      onCommit(draft);
    }
    setDraft(null);
  };

  const applyVel = (e: React.PointerEvent, base: Note[]) => {
    const lane = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const step = Math.floor((e.clientX - lane.left) / CELL_W);
    const v = Math.max(0.05, Math.min(1, 1 - (e.clientY - lane.top) / VEL_H));
    const src = draft ?? base;
    const target = src.find((n) => Math.round(n.start / STEP) === step);
    if (target) setDraft(src.map((n) => (n.id === target.id ? { ...n, velocity: v } : n)));
  };

  const toggleSlide = (n: Note) => {
    const turnOn = !n.slide;
    const sorted = [...notes].sort((a, b) => a.start - b.start);
    const idx = sorted.findIndex((x) => x.id === n.id);
    const prev = sorted[idx - 1];
    onCommit(
      notes.map((x) => {
        if (x.id === n.id) return { ...x, slide: turnOn };
        // Turning a slide on stretches the previous note to meet this one, so the glide is audible.
        if (turnOn && prev && x.id === prev.id && x.start + x.duration < n.start) return { ...x, duration: n.start - x.start };
        return x;
      }),
    );
  };

  // Slide connectors: diagonal from the end of the previous note into the sliding note.
  const sorted = [...shown].sort((a, b) => a.start - b.start);
  const connectors = sorted
    .map((n, i) => ({ n, prev: sorted[i - 1] }))
    .filter(({ n, prev }) => n.slide && prev)
    .map(({ n, prev }) => ({
      id: n.id,
      x1: (n.start / STEP) * CELL_W - 2,
      y1: yOf(prev!.pitch) + ROW_H / 2,
      x2: (n.start / STEP) * CELL_W + 8,
      y2: yOf(n.pitch) + ROW_H / 2,
    }));

  return (
    <div className="stepseq" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} tabIndex={0} onKeyDown={sel.onKeyDown}>
      <div className="pr-toolbar">
        <EditToolSwitch tool={tool} onChange={switchTool} />
        <SelectionActions count={sel.selected.size} noun="note" onAll={() => { setTool('select'); sel.selectAll(); }} onDuplicate={sel.duplicate} onDelete={sel.remove} />
        <span className="pr-hint">
          {sel.message || (tool === 'select' ? 'Drag a box around notes, then drag any one to move them all · tap a note to add or remove it' : 'Click to add · drag right edge to resize · double-click to delete')}
        </span>
      </div>
      <div className="ss-scroll">
        <div className="ss-inner" style={{ width: width + KEYS_W, height: height + VEL_H + SLIDE_H + 20 }}>
          <div className="ss-head" style={{ left: KEYS_W, width }}>
            {Array.from({ length: steps }, (_, i) => (
              <span key={i} className={i % stepsPerBar === 0 ? 'bar' : i % stepsPerBeat === 0 ? 'beat' : ''} style={{ left: i * CELL_W, width: CELL_W }}>
                {i % stepsPerBar === 0 ? i / stepsPerBar + 1 : i % stepsPerBeat === 0 ? '·' : ''}
              </span>
            ))}
          </div>
          <div className="ss-keys" style={{ top: 20, height }}>
            {rows.map((p) => (
              <div key={p} className={`ss-key ${isBlackKey(p) ? 'black' : 'white'} ${(p - root) % 12 === 0 ? 'root' : ''}`} style={{ height: ROW_H }} onPointerDown={() => onPreview(p)}>
                {noteName(p)}
              </div>
            ))}
          </div>
          <div ref={gridRef} className={`ss-grid ${tool === 'select' ? 'selecting' : ''}`} style={{ left: KEYS_W, top: 20, width, height }} onPointerDown={onCellDown} onContextMenu={(e) => e.preventDefault()}>
            {rows.map((p) => (
              <div key={p} className={`ss-row ${inScale(p, root, scaleId) ? 'in-key' : ''} ${(p - root) % 12 === 0 ? 'root-row' : ''}`} style={{ top: yOf(p), height: ROW_H }} />
            ))}
            {Array.from({ length: steps + 1 }, (_, i) => (
              <div key={i} className={`ss-vline ${i % stepsPerBar === 0 ? 'bar' : i % stepsPerBeat === 0 ? 'beat' : ''}`} style={{ left: i * CELL_W }} />
            ))}
            <svg className="ss-slides" width={width} height={height}>
              {connectors.map((c) => (
                <line key={c.id} x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} />
              ))}
            </svg>
            {shown.map((n) => (
              <div
                key={n.id}
                className={`ss-note ${n.id === selectedId || sel.selected.has(n.id) ? 'selected' : ''} ${n.slide ? 'slide' : ''}`}
                style={{
                  left: (n.start / STEP) * CELL_W + 1,
                  top: yOf(n.pitch) + 1,
                  width: Math.max(8, (n.duration / STEP) * CELL_W - 2),
                  height: ROW_H - 2,
                  opacity: 0.45 + n.velocity * 0.55,
                }}
                onPointerDown={(e) => onNoteDown(e, n)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onCommit(notes.filter((x) => x.id !== n.id));
                  sel.select([]);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onCommit(notes.filter((x) => x.id !== n.id));
                  sel.select([]);
                }}
                title={`${noteName(n.pitch)}${n.slide ? ' · slide' : ''} · vel ${Math.round(n.velocity * 127)}`}
              >
                <span>{noteName(n.pitch)}</span>
                <i className="ss-resize" />
              </div>
            ))}
            {box && <div className="pr-marquee" style={box} />}
            <div className="ss-playhead" ref={playRef} style={{ height }} />
          </div>
          <div className="ss-lane-label" style={{ top: height + 20, height: SLIDE_H }}>
            SLIDE
          </div>
          <div className="ss-slide-lane" style={{ left: KEYS_W, top: height + 20, width, height: SLIDE_H }}>
            {sorted.map((n, i) =>
              i === 0 ? null : (
                <button
                  key={n.id}
                  className={`ss-slide-btn ${n.slide ? 'on' : ''}`}
                  style={{ left: (n.start / STEP) * CELL_W + 2, width: CELL_W - 4 }}
                  onClick={() => toggleSlide(n)}
                  title={n.slide ? 'Slide on (glides from the previous note)' : 'Add a slide into this note'}
                >
                  S
                </button>
              ),
            )}
          </div>
          <div className="ss-lane-label" style={{ top: height + 20 + SLIDE_H, height: VEL_H }}>
            VEL
          </div>
          <div
            className="ss-vel-lane"
            style={{ left: KEYS_W, top: height + 20 + SLIDE_H, width, height: VEL_H }}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
              dragRef.current = { kind: 'velocity', orig: notes };
              applyVel(e, notes);
            }}
          >
            {shown.map((n) => (
              <div key={n.id} className="ss-vel" style={{ left: (n.start / STEP) * CELL_W + 6, width: CELL_W - 12, height: n.velocity * (VEL_H - 4) }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
