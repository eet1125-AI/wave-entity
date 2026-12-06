import { ModuleBar } from '../components/ModuleBar';
import { NOTE_POOLS, PHRASE_SHAPES, RHYTHM_GENRES } from '../music/structured';
import { useCallback, useMemo, useState } from 'react';
import { type LayerId, useStore } from '../state/store';
import {
  type NoteLength,
  generateComplementaryVariation,
  generateCounterMelody,
  generateMelody,
  surpriseParams,
} from '../music/melodyGenerator';
import { MOODS, NOTE_NAMES, SCALES, getScale, keyLabel } from '../music/theory';
import { quantize, transpose, transposeInKey } from '../music/edit';
import { uid } from '../music/types';
import { chordName, chordSlots, progressionLength } from '../music/chords';
import { PianoRoll } from '../components/PianoRoll';
import { Panel, Segmented, Select, Slider } from '../components/controls';
import { Icon } from '../components/Icons';
import { type VoiceId, getVoice } from '../audio/voices';
import { InstrumentPicker, InstrumentSelect } from '../components/InstrumentPicker';
import { engine } from '../audio/engine';
import { type MidiTrackSpec, downloadMidi } from '../export/midi';

const LAYER_INFO: Record<LayerId, { name: string; color: string; ghost: string }> = {
  main: { name: 'Melody', color: 'var(--accent)', ghost: 'rgba(0, 229, 255, 0.55)' },
  counter: { name: 'Counter', color: 'var(--accent-2)', ghost: 'rgba(181, 92, 255, 0.55)' },
  variation: { name: 'Answer', color: 'var(--accent-3)', ghost: 'rgba(255, 77, 141, 0.55)' },
};

const GRIDS = [
  { value: 1, label: '1/4' },
  { value: 0.5, label: '1/8' },
  { value: 1 / 3, label: '1/8T' },
  { value: 0.25, label: '1/16' },
  { value: 1 / 6, label: '1/16T' },
  { value: 0.125, label: '1/32' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function MelodyRoulette() {
  const s = useStore();
  const { roulette, root, scaleId, timeSig, bpm, settings } = s;
  const { params, layers, activeLayer, lengthBeats, grid, history } = roulette;
  const progression = s.chords.progression;
  const bpb = timeSig[0] * (4 / timeSig[1]);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2600);
  };

  const active = layers[activeLayer];
  const structured = (params.mode ?? 'structured') === 'structured';
  const hasMelody = layers.main.notes.length > 0;

  const generate = useCallback(
    async (override?: Partial<typeof params>, label?: string) => {
      const follow = roulette.followChords && progression.length > 0;
      const chordLen = progressionLength(progression);
      const p = {
        ...params,
        ...override,
        root,
        scaleId,
        beatsPerBar: bpb,
        seed: override?.seed,
        ...(follow ? { chords: chordSlots(progression), bars: Math.max(1, Math.ceil(chordLen / bpb)) } : {}),
      };
      const g = generateMelody(p);
      // Keep counter/answer in sync with the new melody only if they were in use.
      s.commitNotes('main', g.notes, g.lengthBeats);
      if (layers.counter.notes.length) s.updateLayer('counter', { notes: generateCounterMelody(g.notes, p, g.lengthBeats) });
      if (layers.variation.notes.length) s.updateLayer('variation', { notes: generateComplementaryVariation(g.notes, p, g.lengthBeats) });
      s.setActiveLayer('main');
      s.pushHistory({
        id: uid('h'),
        label: label ?? `${keyLabel(root, scaleId)} · ${cap(p.mood)}`,
        createdAt: Date.now(),
        seed: g.seed,
        params: { ...p, seed: g.seed },
        notes: g.notes,
        lengthBeats: g.lengthBeats,
      });
      if (!engine.playing) await engine.play();
    },
    [params, root, scaleId, bpb, layers.counter.notes.length, layers.variation.notes.length, s, roulette.followChords, progression],
  );

  const surprise = async () => {
    const p = surpriseParams({ ...params, beatsPerBar: bpb });
    s.setKey(p.root, p.scaleId);
    s.setParams(p);
    const g = generateMelody(p);
    s.commitNotes('main', g.notes, g.lengthBeats);
    s.updateLayer('counter', { notes: [] });
    s.updateLayer('variation', { notes: [] });
    s.setActiveLayer('main');
    s.pushHistory({
      id: uid('h'),
      label: `Surprise · ${NOTE_NAMES[p.root]} ${getScale(p.scaleId).name} · ${cap(p.mood)}`,
      createdAt: Date.now(),
      seed: g.seed,
      params: { ...p, seed: g.seed },
      notes: g.notes,
      lengthBeats: g.lengthBeats,
    });
    flash(`Surprise: ${NOTE_NAMES[p.root]} ${getScale(p.scaleId).name}, ${p.mood}, ${p.bars} bars`);
    if (!engine.playing) await engine.play();
  };

  const makeCounter = () => {
    if (!hasMelody) return flash('Generate a melody first.');
    const notes = generateCounterMelody(layers.main.notes, { ...params, root, scaleId }, lengthBeats);
    s.commitNotes('counter', notes);
    s.updateLayer('counter', { muted: false });
    s.setActiveLayer('counter');
  };

  const makeAnswer = () => {
    if (!hasMelody) return flash('Generate a melody first.');
    const notes = generateComplementaryVariation(layers.main.notes, { ...params, root, scaleId }, lengthBeats);
    s.commitNotes('variation', notes);
    s.updateLayer('variation', { muted: false });
    s.setActiveLayer('variation');
  };

  const edit = (fn: (n: typeof active.notes) => typeof active.notes) => s.commitNotes(activeLayer, fn(active.notes));

  const preview = (pitch: number) => {
    if (settings.previewOnEdit) engine.previewNote(`preview-${activeLayer}`, active.voice, pitch, 0.3);
  };

  // Switching instrument plays a short chord on it so you hear the change straight away.
  const setVoice = (l: LayerId, voice: VoiceId) => {
    s.updateLayer(l, { voice });
    if (engine.playing) return;
    const base = 48 + root + (l === 'counter' ? 0 : 12);
    const third = getScale(scaleId).minor ? 3 : 4;
    [0, third, 7].forEach((iv, i) => window.setTimeout(() => engine.previewNote(`preview-${l}`, voice, base + iv, 0.9, 0.7), i * 40));
  };

  const exportOpts = { bpm, timeSignature: timeSig, root, scaleId };
  const baseName = `${settings.midiFilePrefix}_${NOTE_NAMES[root]}${getScale(scaleId).minor ? 'm' : ''}_${bpm}bpm`;
  const layerTrack = (l: LayerId): MidiTrackSpec => ({
    name: LAYER_INFO[l].name,
    notes: layers[l].notes,
    program: getVoice(layers[l].voice).gmProgram,
  });
  const exportLayer = (l: LayerId) => {
    if (!layers[l].notes.length) return flash(`The ${LAYER_INFO[l].name} layer is empty.`);
    downloadMidi([layerTrack(l)], exportOpts, `${baseName}_${LAYER_INFO[l].name}`);
    flash(`Saved ${LAYER_INFO[l].name} MIDI`);
  };
  const exportAll = () => {
    const ls = (Object.keys(layers) as LayerId[]).filter((l) => layers[l].notes.length);
    if (!ls.length) return flash('Nothing to export yet.');
    downloadMidi(ls.map(layerTrack), exportOpts, `${baseName}_all_layers`);
    flash(`Saved ${ls.length}-track MIDI`);
  };

  const ghosts = useMemo(
    () =>
      (Object.keys(layers) as LayerId[])
        .filter((l) => l !== activeLayer && layers[l].notes.length && !layers[l].muted)
        .map((l) => ({ notes: layers[l].notes, color: LAYER_INFO[l].ghost })),
    [layers, activeLayer],
  );

  return (
    <div className="page roulette">
      <div className="page-head">
        <div>
          <h1>Melody Roulette</h1>
          <p className="sub">
            {keyLabel(root, scaleId)} · {bpm} BPM · {params.bars} bar{params.bars > 1 ? 's' : ''} · {cap(params.mood)}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary lg" onClick={() => generate()}>
            <Icon.dice /> Generate
          </button>
          <button className="btn lg" onClick={() => generate({}, undefined)} disabled={!hasMelody} title="Same settings, new roll of the dice">
            New variation
          </button>
          <button className="btn lg surprise" onClick={surprise}>
            <Icon.spark /> Surprise Me
          </button>
        </div>
      </div>
      <ModuleBar
        parts={[['melody', 'Melody']]}
        hasNotes={layers.main.notes.length + layers.counter.notes.length + layers.variation.notes.length > 0}
        onClear={() => s.clearMelody()}
        clearLabel="Clear all layers"
      />

      <div className="roulette-grid">
        <Panel title="Generator" className="controls-panel">
          <div className="ctl-row two">
            <Select label="Key" value={root} options={NOTE_NAMES.map((n, i) => ({ value: i, label: n }))} onChange={(v) => s.setKey(v, scaleId)} />
            <Select label="Scale" value={scaleId} options={SCALES.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => s.setKey(root, v)} />
          </div>
          <Segmented<'structured' | 'random'>
            label="Mode"
            value={structured ? 'structured' : 'random'}
            options={[
              { value: 'structured', label: 'Structured' },
              { value: 'random', label: 'Free / random' },
            ]}
            onChange={(mode) => s.setParams({ mode })}
          />
          <p className="fine">
            {structured
              ? 'Builds a one-bar hook and repeats it with variations, landing on chord tones and resolving home, like a producer would.'
              : 'Anything goes: every bar is new. Good for happy accidents.'}
          </p>
          {structured && (
            <>
              <div className="ctl-row two">
                <Select label="Rhythm style" value={params.rhythmGenre ?? 'trap'} options={RHYTHM_GENRES} onChange={(rhythmGenre) => s.setParams({ rhythmGenre })} />
                <Select label="Note pool" value={params.notePool ?? 'minorPent'} options={NOTE_POOLS} onChange={(notePool) => s.setParams({ notePool })} />
              </div>
              <Segmented
                label="Phrase shape"
                value={params.phraseShape ?? 'AAAB'}
                options={PHRASE_SHAPES.map((x) => ({ value: x.value, label: x.label }))}
                onChange={(phraseShape) => s.setParams({ phraseShape })}
              />
              <Slider
                label="Chaos"
                value={params.chaos ?? 0}
                min={0}
                max={1}
                onChange={(chaos) => s.setParams({ chaos })}
                format={pct}
                title="0% = tight, repetitive hook. 100% = close to Free mode."
              />
            </>
          )}
          <Select label="Mood" value={params.mood} options={MOODS.map((m) => ({ value: m, label: cap(m) }))} onChange={(mood) => s.setParams({ mood })} />
          <Segmented
            label="Loop length (bars)"
            value={params.bars}
            options={[1, 2, 4, 8, 16].map((b) => ({ value: b, label: String(b) }))}
            onChange={(bars) => s.setParams({ bars })}
          />
          <Segmented<NoteLength>
            label="Note length"
            value={params.noteLength}
            options={[
              { value: 'short', label: 'Short' },
              { value: 'medium', label: 'Med' },
              { value: 'long', label: 'Long' },
              { value: 'mixed', label: 'Mixed' },
            ]}
            onChange={(noteLength) => s.setParams({ noteLength })}
          />
          <Slider label="Note density" value={params.density} min={0.05} max={1} onChange={(density) => s.setParams({ density })} format={pct} />
          <Slider label="Rhythmic complexity" value={params.complexity} min={0} max={1} onChange={(complexity) => s.setParams({ complexity })} format={pct} />
          <Slider label="Swing" value={params.swing} min={0} max={1} onChange={(swing) => s.setParams({ swing })} format={pct} />
          <Slider label={structured ? 'Variation between repeats' : 'Randomness'} value={params.randomness} min={0} max={1} onChange={(randomness) => s.setParams({ randomness })} format={pct} />
          <Slider label="Humanize" value={params.humanize ?? 0} min={0} max={1} onChange={(humanize) => s.setParams({ humanize })} format={pct} title="Small timing and velocity drift so it feels played, not programmed" />
          <div className="ctl-row two">
            <Select
              label="Lowest octave"
              value={params.octaveLow}
              options={[1, 2, 3, 4, 5, 6].map((o) => ({ value: o, label: `C${o}` }))}
              onChange={(octaveLow) => s.setParams({ octaveLow, octaveHigh: Math.max(octaveLow, params.octaveHigh) })}
            />
            <Select
              label="Highest octave"
              value={params.octaveHigh}
              options={[1, 2, 3, 4, 5, 6, 7].map((o) => ({ value: o, label: `B${o}` }))}
              onChange={(octaveHigh) => s.setParams({ octaveHigh, octaveLow: Math.min(octaveHigh, params.octaveLow) })}
            />
          </div>
          <label className={`check ${progression.length ? '' : 'disabled'}`} title={progression.length ? '' : 'Generate chords in the Chord Explorer first'}>
            <input
              type="checkbox"
              disabled={!progression.length}
              checked={roulette.followChords && progression.length > 0}
              onChange={(e) => useStore.setState((st) => ({ roulette: { ...st.roulette, followChords: e.target.checked } }))}
            />
            Fit melody to Chord Explorer chords
          </label>
          {roulette.followChords && progression.length > 0 && <p className="fine chord-line">{progression.map(chordName).join('  ·  ')}</p>}
          <p className="fine">Changing the key moves your current melody with it.</p>
        </Panel>

        <div className="editor-col">
          <Panel className="layers-panel">
            <div className="layer-tabs">
              {(Object.keys(LAYER_INFO) as LayerId[]).map((l) => (
                <div key={l} className={`layer-tab ${activeLayer === l ? 'active' : ''}`} style={{ ['--lc' as string]: LAYER_INFO[l].color }}>
                  <button className="layer-name" onClick={() => s.setActiveLayer(l)}>
                    <i className="dot" />
                    {LAYER_INFO[l].name}
                    <small>{layers[l].notes.length}</small>
                  </button>
                  <button
                    className={`mini ${layers[l].muted ? 'on' : ''}`}
                    onClick={() => s.updateLayer(l, { muted: !layers[l].muted })}
                    title={layers[l].muted ? 'Unmute' : 'Mute'}
                  >
                    M
                  </button>
                  <InstrumentSelect value={layers[l].voice} onChange={(voice) => setVoice(l, voice)} />
                  <input
                    type="range"
                    min={-30}
                    max={6}
                    step={0.5}
                    value={layers[l].volumeDb}
                    onChange={(e) => s.updateLayer(l, { volumeDb: Number(e.target.value) })}
                    title={`Volume ${layers[l].volumeDb} dB`}
                    style={{ ['--pct' as string]: `${((layers[l].volumeDb + 30) / 36) * 100}%` }}
                  />
                </div>
              ))}
              <div className="layer-gen">
                <button className="btn sm" onClick={makeCounter} title="Generate a counter-melody that interlocks with the melody">
                  + Counter-melody
                </button>
                <button className="btn sm" onClick={makeAnswer} title="Generate a second variation that answers the melody">
                  + Answer variation
                </button>
              </div>
            </div>

            <InstrumentPicker
              value={active.voice}
              onChange={(v) => setVoice(activeLayer, v)}
              label={LAYER_INFO[activeLayer].name}
              color={LAYER_INFO[activeLayer].color}
            />

            <div className="edit-bar">
              <button className="btn ghost sm icon" onClick={s.undo} disabled={!s.undoStack.length} title="Undo (Ctrl+Z)">
                <Icon.undo />
              </button>
              <button className="btn ghost sm icon" onClick={s.redo} disabled={!s.redoStack.length} title="Redo (Ctrl+Shift+Z)">
                <Icon.redo />
              </button>
              <span className="sep" />
              <label className="inline">
                Grid
                <select value={grid} onChange={(e) => s.setGrid(Number(e.target.value))}>
                  {GRIDS.map((g) => (
                    <option key={g.label} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn ghost sm" onClick={() => edit((n) => quantize(n, grid))} title="Snap note starts and lengths to the grid">
                Quantize
              </button>
              <span className="sep" />
              <button className="btn ghost sm" onClick={() => edit((n) => transpose(n, -12))}>
                Oct −
              </button>
              <button className="btn ghost sm" onClick={() => edit((n) => transpose(n, 12))}>
                Oct +
              </button>
              <button className="btn ghost sm" onClick={() => edit((n) => transpose(n, -1))} title="Transpose down a semitone">
                −1 st
              </button>
              <button className="btn ghost sm" onClick={() => edit((n) => transpose(n, 1))} title="Transpose up a semitone">
                +1 st
              </button>
              <button className="btn ghost sm" onClick={() => edit((n) => transposeInKey(n, -1, root, scaleId))} title="Move down one scale step, staying in key">
                Step ↓
              </button>
              <button className="btn ghost sm" onClick={() => edit((n) => transposeInKey(n, 1, root, scaleId))} title="Move up one scale step, staying in key">
                Step ↑
              </button>
              <span className="sep" />
              <button className="btn ghost sm danger" onClick={() => edit(() => [])} disabled={!active.notes.length}>
                Clear
              </button>
            </div>

            <PianoRoll
              notes={active.notes}
              ghosts={ghosts}
              lengthBeats={lengthBeats}
              beatsPerBar={bpb}
              grid={grid}
              root={root}
              scaleId={scaleId}
              color={LAYER_INFO[activeLayer].color}
              showNoteNames={settings.showNoteNames}
              defaultVelocity={settings.defaultVelocity}
              onCommit={(notes) => s.commitNotes(activeLayer, notes)}
              onPreview={preview}
            />
            {!hasMelody && activeLayer === 'main' && (
              <div className="empty-hint">
                Press <b>Generate</b> or <b>Surprise Me</b>, or click in the grid to draw notes.
              </div>
            )}
          </Panel>

          <div className="bottom-row">
            <Panel title="Export MIDI" className="export-panel">
              <p className="fine">Standard MIDI files with tempo, time signature and key. Drag them straight into Studio One.</p>
              <div className="btn-row">
                {(Object.keys(LAYER_INFO) as LayerId[]).map((l) => (
                  <button key={l} className="btn" onClick={() => exportLayer(l)} disabled={!layers[l].notes.length}>
                    <Icon.download /> {LAYER_INFO[l].name}
                  </button>
                ))}
                <button className="btn primary" onClick={exportAll} disabled={!hasMelody}>
                  <Icon.download /> All layers (multi-track)
                </button>
              </div>
              <div className="btn-row">
                <button
                  className="btn ghost sm"
                  disabled={!hasMelody}
                  onClick={() => {
                    s.shareMelody(active.notes, 'Melody Roulette', lengthBeats);
                    flash('Sent. Melody Mutation will pick it up when it arrives in step 3.');
                  }}
                >
                  <Icon.send /> Send to Mutation
                </button>
              </div>
            </Panel>

            <Panel
              title="History"
              className="history-panel"
              actions={
                history.length > 0 && (
                  <button className="btn ghost sm" onClick={s.clearHistory}>
                    Clear
                  </button>
                )
              }
            >
              {history.length === 0 ? (
                <p className="fine">Every idea you generate lands here, so you can always go back.</p>
              ) : (
                <ul className="history">
                  {history.map((h) => (
                    <li key={h.id}>
                      <button
                        onClick={() => {
                          if (h.params.root !== root || h.params.scaleId !== scaleId) {
                            useStore.setState({ root: h.params.root, scaleId: h.params.scaleId });
                          }
                          s.setParams({ ...h.params });
                          s.commitNotes('main', h.notes, h.lengthBeats);
                          s.setActiveLayer('main');
                        }}
                        title={`Seed ${h.seed}`}
                      >
                        <span>{h.label}</span>
                        <small>
                          {h.params.bars} bars · {h.notes.length} notes · {new Date(h.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
