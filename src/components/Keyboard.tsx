import { useEffect, useRef, useState } from 'react';
import { isBlackKey, noteName } from '../music/theory';

interface Props {
  octave: number; // lowest C = (octave+1)*12
  octaves?: number;
  onNoteOn: (midi: number) => void;
  onNoteOff: (midi: number) => void;
  onOctave: (o: number) => void;
  rootPc?: number;
}

// Computer keys → semitones above the lowest C (two rows like most DAWs).
const KEYMAP: Record<string, number> = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 };

/** On-screen piano keyboard, playable with mouse/touch and the computer keyboard (A–; keys, Z/X = octave). */
export function Keyboard({ octave, octaves = 2, onNoteOn, onNoteOff, onOctave, rootPc }: Props) {
  const [down, setDown] = useState<Set<number>>(new Set());
  const held = useRef(new Set<number>());
  const pointerNote = useRef<number | null>(null);
  const base = (octave + 1) * 12;
  const keys = Array.from({ length: octaves * 12 + 1 }, (_, i) => base + i);
  const whites = keys.filter((k) => !isBlackKey(k));

  const on = (m: number) => {
    if (held.current.has(m)) return;
    held.current.add(m);
    setDown(new Set(held.current));
    onNoteOn(m);
  };
  const off = (m: number) => {
    if (!held.current.has(m)) return;
    held.current.delete(m);
    setDown(new Set(held.current));
    onNoteOff(m);
  };

  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      return el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
    };
    const kd = (e: KeyboardEvent) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z') return onOctave(Math.max(0, octave - 1));
      if (k === 'x') return onOctave(Math.min(7, octave + 1));
      if (k in KEYMAP && !e.repeat) {
        e.preventDefault();
        on(base + KEYMAP[k]);
      }
    };
    const ku = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k in KEYMAP) off(base + KEYMAP[k]);
    };
    const blur = () => [...held.current].forEach(off);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      [...held.current].forEach(off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [octave, base]);

  const whiteW = 100 / whites.length;
  return (
    <div className="keyboard-wrap">
      <div className="kb-oct">
        <button className="btn ghost sm" onClick={() => onOctave(Math.max(0, octave - 1))} title="Octave down (Z)">
          −
        </button>
        <span>C{octave}</span>
        <button className="btn ghost sm" onClick={() => onOctave(Math.min(7, octave + 1))} title="Octave up (X)">
          +
        </button>
      </div>
      <div
        className="keyboard"
        onPointerUp={() => {
          if (pointerNote.current !== null) off(pointerNote.current);
          pointerNote.current = null;
        }}
        onPointerLeave={() => {
          if (pointerNote.current !== null) off(pointerNote.current);
          pointerNote.current = null;
        }}
      >
        {keys.map((m) => {
          const black = isBlackKey(m);
          const wi = whites.findIndex((w) => w > m);
          const left = black ? (wi - 1) * whiteW + whiteW * 0.68 : whites.indexOf(m) * whiteW;
          const kmIdx = Object.entries(KEYMAP).find(([, v]) => base + v === m)?.[0];
          return (
            <div
              key={m}
              className={`kb-key ${black ? 'black' : 'white'} ${down.has(m) ? 'down' : ''} ${rootPc !== undefined && m % 12 === rootPc ? 'root' : ''}`}
              style={{ left: `${left}%`, width: `${black ? whiteW * 0.64 : whiteW}%` }}
              onPointerDown={(e) => {
                (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                pointerNote.current = m;
                on(m);
              }}
              onPointerEnter={(e) => {
                if (e.buttons === 1 && pointerNote.current !== null && pointerNote.current !== m) {
                  off(pointerNote.current);
                  pointerNote.current = m;
                  on(m);
                }
              }}
            >
              {!black && m % 12 === 0 && <span className="kb-label">{noteName(m)}</span>}
              {kmIdx && <span className="kb-hint">{kmIdx.toUpperCase()}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
