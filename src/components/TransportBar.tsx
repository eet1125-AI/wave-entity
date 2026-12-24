import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { useShallow } from 'zustand/react/shallow';
import { engine } from '../audio/engine';
import { Icon } from './Icons';
import { ExportAudio } from './ExportAudio';
import { PeekButton, ThemeButton } from './ThemePicker';
import { MidiButton } from './MidiPanel';
import { NOTE_NAMES, SCALES, TIME_SIGNATURES } from '../music/theory';

export function usePlaying() {
  const [playing, setPlaying] = useState(engine.playing);
  useEffect(() => engine.subscribe(() => setPlaying(engine.playing)), []);
  return playing;
}

/** Playing or counting in: whenever the Play button should say Stop. */
export function useRunning() {
  const [running, setRunning] = useState(engine.playing || engine.counting);
  useEffect(() => engine.subscribe(() => setRunning(engine.playing || engine.counting)), []);
  return running;
}

export function TransportBar() {
  const { bpm, masterDb, metronome, root, scaleId, timeSig, setBpm, setMasterDb, setMetronome, setKey, setTimeSig } = useStore();
  const playing = useRunning();
  const mix = useStore((s) => s.mix);
  const setMix = useStore((s) => s.setMix);
  const solo = useStore((s) => s.solo);
  const songMode = useStore((s) => s.songMode);
  const undoLabel = useStore((s) => s.undoStack[s.undoStack.length - 1]?.label);
  const redoLabel = useStore((s) => s.redoStack[s.redoStack.length - 1]?.label);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const setSongMode = useStore((s) => s.setSongMode);
  const mixHas = useStore(
    useShallow((s) => ({
      melody: s.roulette.layers.main.notes.length > 0,
      chords: s.chords.progression.length > 0,
      bass: s.chords.bass.length > 0,
      b808: s.lab808.notes.length > 0,
      drums: Object.values(s.drums.pattern.vel).some((r) => r.some((v) => v > 0)),
    })),
  );
  const meterRef = useRef<HTMLDivElement>(null);
  const posRef = useRef<HTMLSpanElement>(null);
  const [bpmText, setBpmText] = useState(String(bpm));
  const tapTimes = useRef<number[]>([]);

  useEffect(() => setBpmText(String(bpm)), [bpm]);

  // Level meter + position readout.
  useEffect(() => {
    let raf = 0;
    const bpb = timeSig[0] * (4 / timeSig[1]);
    const beatLen = 4 / timeSig[1];
    const loop = () => {
      const db = engine.level();
      const pct = Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 48) / 48)) : 0;
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${pct})`;
      if (posRef.current) {
        const b = engine.playing ? engine.positionBeats() : 0;
        const bar = Math.floor(b / bpb) + 1;
        const beat = Math.floor((b % bpb) / beatLen) + 1;
        const six = Math.floor(((b % beatLen) / beatLen) * 4) + 1;
        posRef.current.textContent = `${bar}.${beat}.${six}`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [timeSig]);

  const tap = () => {
    const now = performance.now();
    tapTimes.current = [...tapTimes.current.filter((t) => now - t < 2500), now].slice(-6);
    const t = tapTimes.current;
    if (t.length >= 3) {
      const avg = (t[t.length - 1] - t[0]) / (t.length - 1);
      setBpm(60000 / avg);
    }
  };

  return (
    <header className="transport">
      <div className="t-group">
        <button className={`t-btn play ${playing ? 'on' : ''}`} onClick={() => engine.toggle()} title="Play / Stop (Space)" aria-label={playing ? 'Stop' : 'Play'}>
          {playing ? <Icon.stop /> : <Icon.play />}
        </button>
        <button className="t-btn" onClick={() => engine.stop()} title="Stop and return to start" aria-label="Stop">
          <Icon.stop />
        </button>
        <button className="t-btn sm" onClick={undo} disabled={!undoLabel} title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'} aria-label="Undo">
          <Icon.undo />
        </button>
        <button className="t-btn sm" onClick={redo} disabled={!redoLabel} title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'} aria-label="Redo">
          <Icon.redo />
        </button>
        <span className="t-pos" ref={posRef}>
          1.1.1
        </span>
      </div>

      <div className="t-group">
        <label className="t-field">
          <span>BPM</span>
          <input
            type="number"
            min={40}
            max={240}
            value={bpmText}
            onChange={(e) => setBpmText(e.target.value)}
            onBlur={() => setBpm(Number(bpmText) || bpm)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                setBpm(bpm + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
              }
            }}
          />
        </label>
        <button className="btn ghost sm" onClick={tap} title="Tap tempo">
          TAP
        </button>
        <label className="t-field">
          <span>SIG</span>
          <select value={timeSig.join('/')} onChange={(e) => setTimeSig(e.target.value.split('/').map(Number) as [number, number])}>
            {TIME_SIGNATURES.map((ts) => (
              <option key={ts.join('/')} value={ts.join('/')}>
                {ts.join('/')}
              </option>
            ))}
          </select>
        </label>
        <label className="t-field key">
          <span>KEY</span>
          <select value={root} onChange={(e) => setKey(Number(e.target.value), scaleId)}>
            {NOTE_NAMES.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
          <select value={scaleId} onChange={(e) => setKey(root, e.target.value)}>
            {SCALES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <button className={`t-btn sm ${metronome ? 'on' : ''}`} onClick={() => setMetronome(!metronome)} title="Metronome" aria-pressed={metronome}>
          <Icon.metro />
        </button>
      </div>

      <div className="t-group mix" title="Parts the transport plays together">
        {(
          [
            ['melody', 'MEL', mixHas.melody],
            ['chords', 'CHD', mixHas.chords],
            ['bass', 'BASS', mixHas.bass],
            ['b808', '808', mixHas.b808],
            ['drums', 'DRM', mixHas.drums],
          ] as const
        ).map(([k, label, has]) => (
          <button
            key={k}
            className={`mix-btn ${mix[k] ? 'on' : ''} ${has ? 'has' : ''} ${solo.includes(k) ? 'soloed' : ''} ${solo.length && !solo.includes(k) ? 'silenced' : ''}`}
            onClick={() => setMix({ [k]: !mix[k] })}
            title={`${mix[k] ? 'Mute' : 'Unmute'} ${label}${has ? '' : ' (empty)'}${solo.includes(k) ? ' · soloed' : solo.length ? ' · silent while another part is soloed' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>

      {songMode && (
        <button className="song-badge" onClick={() => setSongMode(false)} title="Song mode: the transport plays the whole arrangement. Click to go back to looping.">
          SONG ✕
        </button>
      )}
      <ExportAudio />
      <MidiButton />
      <ThemeButton />
      <PeekButton />

      <div className="t-group master">
        <span className="t-icon">
          <Icon.volume />
        </span>
        <input
          className="master-vol"
          type="range"
          min={-60}
          max={0}
          step={0.5}
          value={masterDb}
          style={{ ['--pct' as string]: `${((masterDb + 60) / 60) * 100}%` }}
          onChange={(e) => setMasterDb(Number(e.target.value))}
          title={`Master ${masterDb <= -60 ? '-∞' : masterDb.toFixed(1)} dB`}
          aria-label="Master volume"
        />
        <div className="meter">
          <div className="meter-fill" ref={meterRef} />
        </div>
      </div>
    </header>
  );
}
