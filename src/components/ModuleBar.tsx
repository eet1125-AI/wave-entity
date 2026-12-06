import { useEffect, useState } from 'react';
import { useStore, type MixKey } from '../state/store';
import { engine } from '../audio/engine';
import { Icon } from './Icons';
import { usePlaying } from './TransportBar';

interface Props {
  /** The mix groups this module owns, e.g. [['chords','Chords'],['bass','Bass']]. */
  parts: [MixKey, string][];
  hasNotes: boolean;
  onClear: () => void;
  clearLabel?: string;
}

/** Per-module Play/Stop, Mute, Solo and Clear all. */
export function ModuleBar({ parts, hasNotes, onClear, clearLabel = 'Clear all' }: Props) {
  const playing = usePlaying();
  const mix = useStore((s) => s.mix);
  const solo = useStore((s) => s.solo);
  const setMix = useStore((s) => s.setMix);
  const toggleSolo = useStore((s) => s.toggleSolo);
  const clearSolo = useStore((s) => s.clearSolo);

  return (
    <div className="module-bar">
      <button className={`btn ${playing ? 'on' : ''}`} onClick={() => (playing ? engine.stop() : engine.play())} title="Play / stop everything (Space)">
        {playing ? <Icon.stop /> : <Icon.play />} {playing ? 'Stop' : 'Play'}
      </button>
      {parts.map(([k, label]) => {
        const muted = !mix[k];
        const soloed = solo.includes(k);
        const silencedBySolo = solo.length > 0 && !soloed;
        return (
          <div key={k} className={`mb-part ${muted || silencedBySolo ? 'silent' : ''}`}>
            {parts.length > 1 && <span className="mb-label">{label}</span>}
            <button className={`mb-btn mute ${muted ? 'on' : ''}`} onClick={() => setMix({ [k]: muted })} aria-pressed={muted} title={muted ? `Unmute ${label}` : `Mute ${label}`}>
              {muted ? 'Muted' : 'Mute'}
            </button>
            <button className={`mb-btn solo ${soloed ? 'on' : ''}`} onClick={() => toggleSolo(k)} aria-pressed={soloed} title={soloed ? `Unsolo ${label}` : `Solo ${label}: hear only this`}>
              Solo
            </button>
          </div>
        );
      })}
      {solo.length > 0 && (
        <button className="btn ghost sm" onClick={clearSolo} title="Turn off every solo">
          Unsolo all
        </button>
      )}
      <span className="mb-spacer" />
      <ConfirmButton disabled={!hasNotes} onConfirm={onClear} label={clearLabel} title="Remove every note in this module" />
    </div>
  );
}

/** A button that needs a second click within 3 seconds, for destructive actions. */
export function ConfirmButton({ label, onConfirm, disabled, title, className = 'btn ghost danger', confirmLabel = 'Click again to clear' }: { label: string; onConfirm: () => void; disabled?: boolean; title?: string; className?: string; confirmLabel?: string }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);
  return (
    <button
      className={`${className} ${confirm ? 'confirm' : ''}`}
      disabled={disabled}
      title={title}
      onClick={() => {
        if (!confirm) return setConfirm(true);
        setConfirm(false);
        onConfirm();
      }}
    >
      {confirm ? confirmLabel : label}
    </button>
  );
}
