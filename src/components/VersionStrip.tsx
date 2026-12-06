import { useState } from 'react';
import { useStore, type TakeModule } from '../state/store';
import { engine } from '../audio/engine';
import type { Note } from '../music/types';

/** A tiny piano-roll picture of the idea, so versions are easy to tell apart. */
function Thumb({ notes, len }: { notes: Note[]; len: number }) {
  if (!notes.length) return null;
  const lo = Math.min(...notes.map((n) => n.pitch));
  const hi = Math.max(...notes.map((n) => n.pitch));
  const span = Math.max(6, hi - lo + 1);
  return (
    <svg className="vs-thumb" viewBox="0 0 64 20" preserveAspectRatio="none" aria-hidden>
      {notes.map((n) => (
        <rect key={n.id} x={(n.start / len) * 64} y={19 - ((n.pitch - lo + 1) / span) * 18} width={Math.max(1.2, (n.duration / len) * 64)} height={1.8} rx={0.6} />
      ))}
    </svg>
  );
}

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

/** The last 10 ideas from one tool (plus starred ones): click to jump back, ★ to keep. */
export function VersionStrip({ module, current, onSave }: { module: TakeModule; current: unknown; onSave: () => void }) {
  const takes = useStore((s) => s.takes).filter((t) => t.module === module);
  const restore = useStore((s) => s.restoreTake);
  const pin = useStore((s) => s.togglePinTake);
  const del = useStore((s) => s.deleteTake);
  const rename = useStore((s) => s.renameTake);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const finish = () => {
    if (editing) rename(editing, draft);
    setEditing(null);
  };
  const total = takes.length;
  return (
    <div className="version-strip">
      <span className="vs-title" title="Every Generate, Variation or Surprise is kept here. Click one to hear it again.">
        Versions
      </span>
      <div className="vs-list">
        {takes.length === 0 && <span className="fine">Each idea you generate shows up here, so you can jump back to it.</span>}
        {takes.map((t, i) => {
          const isCurrent = Object.values(t.data).includes(current);
          return (
            <div key={t.id} className={`vs-item ${isCurrent ? 'current' : ''} ${t.pinned ? 'pinned' : ''}`}>
              {editing === t.id ? (
                <input
                  className="vs-edit"
                  autoFocus
                  value={draft}
                  maxLength={60}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={finish}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') finish();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                  aria-label="Version name"
                />
              ) : (
              <button
                className="vs-main"
                onClick={async () => {
                  restore(t.id);
                  if (!engine.playing) await engine.play();
                }}
                title={`${t.label} · ${new Date(t.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Click to load it (Ctrl+Z goes back).`}
              >
                <span className="vs-num">#{total - i}</span>
                <Thumb notes={((t.data.layers as { main?: { notes: Note[] } } | undefined)?.main?.notes ?? (t.data.notes as Note[] | undefined) ?? [])} len={(t.data.lengthBeats as number | undefined) ?? 16} />
                <span className="vs-label">{t.label}</span>
                <small>{ago(t.createdAt)}</small>
              </button>
              )}
              <button
                className="vs-ren"
                onClick={() => {
                  setEditing(t.id);
                  setDraft(t.label);
                }}
                title="Rename this version"
                aria-label="Rename"
              >
                ✎
              </button>
              <button className={`vs-pin ${t.pinned ? 'on' : ''}`} onClick={() => pin(t.id)} title={t.pinned ? 'Unstar (may drop off after 10 newer ideas)' : 'Star to keep it for good'} aria-pressed={t.pinned}>
                ★
              </button>
              {!isCurrent && (
                <button className="vs-del" onClick={() => del(t.id)} title="Remove this version">
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button className="btn ghost sm" onClick={onSave} title="Keep what you have now (including your edits) as a version">
        + Save version
      </button>
    </div>
  );
}
