import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../music/types';
import { uid } from '../music/types';
import { inScale, isBlackKey, noteName } from '../music/theory';
import { engine } from '../audio/engine';

export interface GhostLayer {
  notes: Note[];
  color: string;
}

interface Props {
  notes: Note[];
  ghosts?: GhostLayer[];
  lengthBeats: number;
  beatsPerBar: number;
  grid: number;
  root: number;
  scaleId: string;
  color?: string;
  showNoteNames?: boolean;
  defaultVelocity?: number;
  onCommit: (notes: Note[]) => void;
  onPreview?: (pitch: number) => void;
  /** Display only (no editing, no velocity lane). */
  readOnly?: boolean;
  maxHeight?: number;
}

const ROW_H = 14;
const KEYS_W = 56;
const VEL_H = 56;
const MIN_ROWS = 30;

type Drag =
  | { kind: 'move'; startX: number; startY: number; orig: Note[]; ids: Set<string>; lastPitchDelta: number }
  | { kind: 'resize'; startX: number; orig: Note[]; ids: Set<string> }
  | { kind: 'create'; startX: number; id: string; orig: Note[] }
  | { kind: 'velocity'; orig: Note[] }
  | { kind: 'select'; x0: number; y0: number; x1: number; y1: number; additive: boolean; base: Set<string> };

export function PianoRoll({
  notes,
  ghosts = [],
  lengthBeats,
  beatsPerBar,
  grid,
  root,
  scaleId,
  color = 'var(--accent)',
  showNoteNames = true,
  defaultVelocity = 0.8,
  onCommit,
  onPreview,
  readOnly = false,
  maxHeight,
}: Props) {
  const [zoom, setZoom] = useState(64); // px per beat
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Note[] | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const lastLen = useRef(grid);
  const keysRef = useRef<HTMLDivElement>(null);
  const velLabelRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  // Keep the keyboard pinned left and the bar ruler pinned top while scrolling.
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const x = `translateX(${el.scrollLeft}px)`;
    if (keysRef.current) keysRef.current.style.transform = x;
    if (velLabelRef.current) velLabelRef.current.style.transform = x;
    if (rulerRef.current) rulerRef.current.style.transform = `translateY(${el.scrollTop}px)`;
  };
  const shown = draft ?? notes;

  // Pitch range grows to fit notes but never shrinks while you edit, so the view stays put.
  const [range, setRange] = useState<[number, number]>([57, 84]);
  useEffect(() => {
    const all = [...notes, ...ghosts.flatMap((g) => g.notes)];
    if (!all.length) return;
    const lo = Math.min(...all.map((n) => n.pitch));
    const hi = Math.max(...all.map((n) => n.pitch));
    setRange(([rlo, rhi]) => {
      let nlo = rlo;
      let nhi = rhi;
      if (lo < rlo + 2 || hi > rhi - 2 || rhi - rlo > Math.max(MIN_ROWS, hi - lo + 24)) {
        nlo = lo - 5;
        nhi = hi + 5;
        if (nhi - nlo < MIN_ROWS) {
          const mid = Math.round((nhi + nlo) / 2);
          nlo = mid - MIN_ROWS / 2;
          nhi = mid + MIN_ROWS / 2;
        }
      }
      nlo = Math.max(0, nlo);
      nhi = Math.min(127, nhi);
      return nlo === rlo && nhi === rhi ? [rlo, rhi] : [nlo, nhi];
    });
  }, [notes, ghosts]);

  const [lo, hi] = range;
  const rows = hi - lo + 1;
  const width = Math.max(1, lengthBeats) * zoom;
  const height = rows * ROW_H;

  const pitchToY = useCallback((p: number) => (hi - p) * ROW_H, [hi]);
  const beatToX = useCallback((b: number) => b * zoom, [zoom]);

  const pointFromEvent = (e: { clientX: number; clientY: number }) => {
    const rect = gridRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return { x, y, beat: x / zoom, pitch: hi - Math.floor(y / ROW_H) };
  };
  const snap = (b: number, free: boolean) => (free ? b : Math.floor(b / grid + 1e-6) * grid);

  // Playhead follows the shared transport.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (playheadRef.current) {
        const playing = engine.playing;
        playheadRef.current.style.display = playing ? 'block' : 'none';
        if (playing) {
          const loop = engine.getLoopBeats() || lengthBeats;
          playheadRef.current.style.transform = `translateX(${(engine.positionBeats() % loop) * zoom}px)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [zoom, lengthBeats]);

  const finish = useCallback(
    (result: Note[] | null) => {
      dragRef.current = null;
      setDraft(null);
      setMarquee(null);
      if (result) onCommit(result);
    },
    [onCommit],
  );

  const onGridPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || readOnly) return;
    const pt = pointFromEvent(e);
    if (pt.pitch < lo || pt.pitch > hi) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      dragRef.current = { kind: 'select', x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, additive: true, base: new Set(selected) };
      setMarquee({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
      return;
    }
    const start = snap(pt.beat, e.altKey);
    if (start >= lengthBeats) return;
    const n: Note = {
      id: uid(),
      pitch: pt.pitch,
      start,
      duration: Math.min(lastLen.current, lengthBeats - start),
      velocity: defaultVelocity,
    };
    const next = [...notes, n];
    dragRef.current = { kind: 'create', startX: pt.x, id: n.id, orig: next };
    setDraft(next);
    setSelected(new Set([n.id]));
    onPreview?.(n.pitch);
  };

  const onNotePointerDown = (e: React.PointerEvent, n: Note) => {
    e.stopPropagation();
    if (e.button === 2 || readOnly) {
      if (readOnly) onPreview?.(n.pitch);
      return;
    }
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const pt = pointFromEvent(e);
    let sel = selected;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      sel = new Set(selected);
      if (sel.has(n.id)) sel.delete(n.id);
      else sel.add(n.id);
    } else if (!selected.has(n.id)) {
      sel = new Set([n.id]);
    }
    setSelected(sel);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const nearRight = e.clientX > rect.right - Math.min(8, rect.width / 3);
    if (nearRight) {
      dragRef.current = { kind: 'resize', startX: pt.x, orig: notes, ids: sel.has(n.id) ? sel : new Set([n.id]) };
    } else {
      dragRef.current = { kind: 'move', startX: pt.x, startY: pt.y, orig: notes, ids: sel.has(n.id) ? sel : new Set([n.id]), lastPitchDelta: 0 };
      onPreview?.(n.pitch);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const pt = pointFromEvent(e);
    const free = e.altKey;
    if (d.kind === 'move') {
      let dBeat = (pt.x - d.startX) / zoom;
      if (!free) dBeat = Math.round(dBeat / grid) * grid;
      const dPitch = -Math.round((pt.y - d.startY) / ROW_H);
      const moved = d.orig.map((n) => {
        if (!d.ids.has(n.id)) return n;
        const start = Math.max(0, Math.min(lengthBeats - grid, n.start + dBeat));
        return { ...n, start, pitch: Math.max(0, Math.min(127, n.pitch + dPitch)) };
      });
      if (dPitch !== d.lastPitchDelta) {
        d.lastPitchDelta = dPitch;
        const first = moved.find((n) => d.ids.has(n.id));
        if (first) onPreview?.(first.pitch);
      }
      setDraft(moved);
    } else if (d.kind === 'resize') {
      let dBeat = (pt.x - d.startX) / zoom;
      if (!free) dBeat = Math.round(dBeat / grid) * grid;
      const minLen = free ? 0.02 : grid;
      setDraft(
        d.orig.map((n) =>
          d.ids.has(n.id) ? { ...n, duration: Math.max(minLen, Math.min(lengthBeats - n.start, n.duration + dBeat)) } : n,
        ),
      );
    } else if (d.kind === 'create') {
      const created = d.orig.find((n) => n.id === d.id)!;
      const end = free ? pt.beat : Math.ceil(pt.beat / grid - 1e-6) * grid;
      const dur = Math.max(free ? 0.02 : grid, Math.min(lengthBeats - created.start, end - created.start));
      setDraft(d.orig.map((n) => (n.id === d.id ? { ...n, duration: dur } : n)));
    } else if (d.kind === 'select') {
      d.x1 = pt.x;
      d.y1 = pt.y;
      setMarquee({ x0: d.x0, y0: d.y0, x1: pt.x, y1: pt.y });
      const [xa, xb] = [Math.min(d.x0, pt.x), Math.max(d.x0, pt.x)];
      const [ya, yb] = [Math.min(d.y0, pt.y), Math.max(d.y0, pt.y)];
      const hit = new Set(d.base);
      for (const n of notes) {
        const nx0 = beatToX(n.start);
        const nx1 = beatToX(n.start + n.duration);
        const ny0 = pitchToY(n.pitch);
        if (nx1 >= xa && nx0 <= xb && ny0 + ROW_H >= ya && ny0 <= yb) hit.add(n.id);
      }
      setSelected(hit);
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'select') return finish(null);
    if (d.kind === 'create' && draft) {
      const c = draft.find((n) => n.id === d.id);
      if (c) lastLen.current = c.duration;
    }
    if (d.kind === 'resize' && draft) {
      const r = draft.find((n) => d.ids.has(n.id));
      if (r) lastLen.current = r.duration;
    }
    if (!draft) return finish(null);
    finish(draft);
  };

  const deleteNote = (id: string) => {
    if (readOnly) return;
    onCommit(notes.filter((n) => n.id !== id));
    setSelected((s) => {
      const c = new Set(s);
      c.delete(id);
      return c;
    });
  };

  // Keyboard editing while the roll is focused.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (readOnly) return;
    const mod = e.ctrlKey || e.metaKey;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) {
      e.preventDefault();
      onCommit(notes.filter((n) => !selected.has(n.id)));
      setSelected(new Set());
    } else if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelected(new Set(notes.map((n) => n.id)));
    } else if (mod && e.key.toLowerCase() === 'd' && selected.size) {
      e.preventDefault();
      const sel = notes.filter((n) => selected.has(n.id));
      const span = Math.max(...sel.map((n) => n.start + n.duration)) - Math.min(...sel.map((n) => n.start));
      const copies = sel
        .map((n) => ({ ...n, id: uid(), start: n.start + Math.ceil(span / grid) * grid }))
        .filter((n) => n.start < lengthBeats);
      onCommit([...notes, ...copies]);
      setSelected(new Set(copies.map((c) => c.id)));
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && selected.size) {
      e.preventDefault();
      const d = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1);
      onCommit(notes.map((n) => (selected.has(n.id) ? { ...n, pitch: Math.max(0, Math.min(127, n.pitch + d)) } : n)));
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && selected.size) {
      e.preventDefault();
      const d = (e.key === 'ArrowRight' ? 1 : -1) * grid;
      onCommit(
        notes.map((n) => (selected.has(n.id) ? { ...n, start: Math.max(0, Math.min(lengthBeats - grid, n.start + d)) } : n)),
      );
    } else if (e.key === 'Escape') {
      setSelected(new Set());
    }
  };

  // Velocity lane
  const onVelPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { kind: 'velocity', orig: notes };
    applyVelocity(e);
  };
  const applyVelocity = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.kind !== 'velocity') return;
    const lane = e.currentTarget.getBoundingClientRect();
    const beat = (e.clientX - lane.left) / zoom;
    const v = Math.max(0.05, Math.min(1, 1 - (e.clientY - lane.top) / VEL_H));
    const base = draft ?? d.orig;
    const targets = base.filter((n) => beat >= n.start - 0.05 && beat <= n.start + Math.max(n.duration, 0.12));
    if (!targets.length) return;
    const restrict = selected.size > 0 && targets.some((t) => selected.has(t.id));
    setDraft(base.map((n) => (targets.includes(n) && (!restrict || selected.has(n.id)) ? { ...n, velocity: v } : n)));
  };

  const keyRows = useMemo(() => {
    const out = [];
    for (let p = hi; p >= lo; p--) out.push(p);
    return out;
  }, [lo, hi]);

  // Grid background: row stripes (in-key rows lighter), beat and bar lines.
  const rowBg = useMemo(
    () =>
      keyRows.map((p) => (
        <div
          key={p}
          className={`pr-row ${inScale(p, root, scaleId) ? 'in-key' : ''} ${(p - root) % 12 === 0 ? 'root-row' : ''}`}
          style={{ top: pitchToY(p), height: ROW_H }}
        />
      )),
    [keyRows, root, scaleId, pitchToY],
  );

  const gridLines = useMemo(() => {
    const lines = [];
    const sub = grid < 0.25 ? 0.25 : grid;
    for (let b = 0; b <= lengthBeats + 1e-6; b += sub) {
      const isBar = Math.abs(b / beatsPerBar - Math.round(b / beatsPerBar)) < 1e-6;
      const isBeat = Math.abs(b - Math.round(b)) < 1e-6;
      lines.push(<div key={b} className={`pr-vline ${isBar ? 'bar' : isBeat ? 'beat' : ''}`} style={{ left: beatToX(b) }} />);
    }
    return lines;
  }, [grid, lengthBeats, beatsPerBar, beatToX]);

  const bars = Math.ceil(lengthBeats / beatsPerBar);

  return (
    <div className="pianoroll" tabIndex={0} onKeyDown={onKeyDown}>
      <div className="pr-toolbar">
        <span className="pr-hint" style={readOnly ? { visibility: 'hidden' } : undefined}>
          Click to add · drag to move · drag right edge to resize · double-click to delete · Shift-drag to select · Alt = free
        </span>
        <div className="pr-zoom">
          <button className="btn ghost sm" onClick={() => setZoom((z) => Math.max(20, z / 1.25))} aria-label="Zoom out">
            −
          </button>
          <button className="btn ghost sm" onClick={() => setZoom((z) => Math.min(240, z * 1.25))} aria-label="Zoom in">
            +
          </button>
        </div>
      </div>
      <div className="pr-scroll" ref={scrollRef} onScroll={onScroll} style={maxHeight ? { maxHeight } : undefined}>
        <div className="pr-inner" style={{ width: width + KEYS_W, height: height + (readOnly ? 0 : VEL_H) + 22 }}>
          <div className="pr-ruler" ref={rulerRef} style={{ left: KEYS_W, width }}>
            {Array.from({ length: bars }, (_, i) => (
              <div key={i} className="pr-bar-num" style={{ left: beatToX(i * beatsPerBar) }}>
                {i + 1}
              </div>
            ))}
          </div>
          <div className="pr-keys" ref={keysRef} style={{ height, top: 22 }}>
            {keyRows.map((p) => (
              <div
                key={p}
                className={`pr-key ${isBlackKey(p) ? 'black' : 'white'} ${(p - root) % 12 === 0 ? 'root' : ''}`}
                style={{ height: ROW_H }}
                onPointerDown={() => onPreview?.(p)}
                title={noteName(p)}
              >
                {(p % 12 === 0 || ((p - root) % 12 === 0 && showNoteNames)) && <span>{noteName(p)}</span>}
              </div>
            ))}
          </div>
          <div
            ref={gridRef}
            className="pr-grid"
            style={{ left: KEYS_W, top: 22, width, height }}
            onPointerDown={onGridPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onContextMenu={(e) => e.preventDefault()}
          >
            {rowBg}
            {gridLines}
            {ghosts.map((g, gi) =>
              g.notes.map((n) => (
                <div
                  key={`g${gi}${n.id}`}
                  className="pr-note ghost"
                  style={{ left: beatToX(n.start), top: pitchToY(n.pitch) + 1, width: Math.max(3, beatToX(n.duration) - 1), height: ROW_H - 2, borderColor: g.color }}
                />
              )),
            )}
            {shown.map((n) => (
              <div
                key={n.id}
                className={`pr-note ${selected.has(n.id) ? 'selected' : ''} ${n.slide ? 'slide' : ''}`}
                style={{
                  left: beatToX(n.start),
                  top: pitchToY(n.pitch) + 1,
                  width: Math.max(4, beatToX(n.duration) - 1),
                  height: ROW_H - 2,
                  background: color,
                  opacity: 0.45 + n.velocity * 0.55,
                }}
                onPointerDown={(e) => onNotePointerDown(e, n)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  deleteNote(n.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  deleteNote(n.id);
                }}
                title={`${noteName(n.pitch)} · vel ${Math.round(n.velocity * 127)}`}
              >
                {showNoteNames && beatToX(n.duration) > 26 && <span className="pr-note-label">{noteName(n.pitch)}</span>}
                <i className="pr-resize" />
              </div>
            ))}
            {marquee && (
              <div
                className="pr-marquee"
                style={{
                  left: Math.min(marquee.x0, marquee.x1),
                  top: Math.min(marquee.y0, marquee.y1),
                  width: Math.abs(marquee.x1 - marquee.x0),
                  height: Math.abs(marquee.y1 - marquee.y0),
                }}
              />
            )}
            <div className="pr-playhead" ref={playheadRef} style={{ height }} />
          </div>
          {!readOnly && (<>
          <div className="pr-vel-label" ref={velLabelRef} style={{ top: height + 22, height: VEL_H }}>
            VEL
          </div>
          <div
            className="pr-vel"
            style={{ left: KEYS_W, top: height + 22, width, height: VEL_H }}
            onPointerDown={onVelPointerDown}
            onPointerMove={applyVelocity}
            onPointerUp={onPointerUp}
          >
            {shown.map((n) => (
              <div
                key={n.id}
                className={`pr-vel-bar ${selected.has(n.id) ? 'selected' : ''}`}
                style={{ left: beatToX(n.start), height: n.velocity * (VEL_H - 4), background: color }}
              />
            ))}
          </div>
          </>)}
        </div>
      </div>
    </div>
  );
}
