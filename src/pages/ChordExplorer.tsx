import { ModuleBar } from '../components/ModuleBar';
import { VersionStrip } from '../components/VersionStrip';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type ChordRhythm, useStore } from '../state/store';
import {
  BASS_STYLES,
  CHORD_MOODS,
  type Chord,
  EXTENSIONS,
  GENRES,
  VOICINGS,
  applyVoiceLeading,
  chordIntervals,
  chordName,
  chordPitches,
  chordSlots,
  chordsToNotes,
  generateBassline,
  generateProgression,
  harmonyScale,
  progressionLength,
  romanNumeral,
} from '../music/chords';
import { generateMelody } from '../music/melodyGenerator';
import { generate808 } from '../music/pattern808';
import { NOTE_NAMES, SCALES, getScale, keyLabel, noteName } from '../music/theory';
import { uid } from '../music/types';
import { PianoRoll } from '../components/PianoRoll';
import { Panel, Segmented, Select, Slider } from '../components/controls';
import { Icon } from '../components/Icons';
import { InstrumentSelect } from '../components/InstrumentPicker';
import { getVoice } from '../audio/voices';
import { engine } from '../audio/engine';
import { downloadMidi, type MidiTrackSpec } from '../export/midi';

const cap = (s: string) => s.replace(/(^|\s)\S/g, (m) => m.toUpperCase());
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function ChordExplorer() {
  const s = useStore();
  const { chords: cs, root, scaleId, bpm, timeSig, settings } = s;
  const { params, progression } = cs;
  const bpb = timeSig[0] * (4 / timeSig[1]);
  const total = progressionLength(progression);
  const [toast, setToast] = useState<string | null>(null);
  const [current, setCurrent] = useState(-1);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2600);
  };

  // Highlight the chord under the playhead.
  const slotsRef = useRef(chordSlots(progression));
  slotsRef.current = chordSlots(progression);
  useEffect(() => {
    let raf = 0;
    let last = -2;
    const loop = () => {
      let idx = -1;
      const len = slotsRef.current.length ? slotsRef.current[slotsRef.current.length - 1].end : 0;
      if (engine.playing && len > 0) {
        const pos = engine.positionBeats() % len;
        idx = slotsRef.current.findIndex((sl) => pos >= sl.start && pos < sl.end);
      }
      if (idx !== last) {
        last = idx;
        setCurrent(idx);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const setProgression = (progressionNext: Chord[], extra: Partial<typeof cs> = {}) => {
    const bassNeeded = cs.bass.length > 0;
    s.setChords({
      progression: progressionNext,
      bass: bassNeeded ? generateBassline(progressionNext, cs.bassStyle) : cs.bass,
      ...extra,
    });
  };

  const generate = async () => {
    const { chords } = generateProgression({ ...params, root, scaleId, seed: undefined });
    setProgression(chords);
    useStore.getState().addTake('chords', chords.map(chordName).join(' '));
    if (!engine.playing) await engine.play();
  };

  const audition = async (c: Chord) => {
    const pitches = chordPitches(c);
    pitches.forEach((p) => engine.previewNote('preview-chords', cs.voice, p, 1.2, 0.7));
  };

  const updateChord = (i: number, patch: Partial<Chord>) => {
    const next = progression.map((c, j) => (j === i ? { ...c, ...patch } : c));
    setProgression(next);
    audition(next[i]);
  };

  const rerollChord = (i: number) => {
    const c = progression[i];
    const hs = harmonyScale(scaleId);
    const n = getScale(hs).intervals.length;
    const options = Array.from({ length: n }, (_, d) => d).filter((d) => d !== c.degree);
    const degree = options[Math.floor(Math.random() * options.length)];
    updateChord(i, { degree, harmonyScaleId: hs, borrowed: false });
  };

  const applyLeading = () => {
    setProgression(applyVoiceLeading(progression.map((c) => ({ ...c, inversion: 0 }))));
    flash('Inversions picked for the smoothest movement.');
  };

  const extendAll = (ext: Chord['ext']) => setProgression(progression.map((c) => ({ ...c, ext })));
  const voicingAll = (voicing: Chord['voicing']) => setProgression(progression.map((c) => ({ ...c, voicing })));

  const makeBass = () => {
    if (!progression.length) return flash('Generate chords first.');
    s.setChords({ bass: generateBassline(progression, cs.bassStyle) });
    s.setMix({ bass: true });
  };

  const sendMelody = async (open: boolean) => {
    if (!progression.length) return flash('Generate chords first.');
    const rp = s.roulette.params;
    const bars = Math.max(1, Math.ceil(total / bpb));
    const g = generateMelody({ ...rp, root, scaleId, beatsPerBar: bpb, bars, chords: chordSlots(progression), seed: undefined });
    s.setParams({ bars });
    useStore.setState((st) => ({ roulette: { ...st.roulette, followChords: true } }));
    s.commitNotes('main', g.notes, total);
    s.pushHistory({
      id: uid('h'),
      label: `Over chords · ${progression.map(chordName).join(' ')}`,
      createdAt: Date.now(),
      seed: g.seed,
      params: { ...rp, root, scaleId, bars, seed: g.seed },
      notes: g.notes,
      lengthBeats: total,
    });
    s.setMix({ melody: true });
    if (open) s.setSection('roulette');
    else flash('Melody written to Melody Roulette. Press play to hear it with the chords.');
    if (!engine.playing) await engine.play();
  };

  const send808 = () => {
    if (!progression.length) return flash('Generate chords first.');
    const lp = s.lab808.params;
    const bars = Math.max(1, Math.min(8, Math.ceil(total / bpb)));
    const g = generate808({ ...lp, root, scaleId, beatsPerBar: bpb, bars, chords: chordSlots(progression), seed: undefined });
    s.set808({ notes: g.notes, lengthBeats: g.lengthBeats, followChords: true, params: { ...lp, bars } });
    s.setMix({ b808: true });
    s.setSection('lab808');
  };

  const saveFavorite = () => {
    if (!progression.length) return;
    const name = progression.map(chordName).join(' – ');
    s.setChords({ favorites: [{ id: uid('f'), name, createdAt: Date.now(), params: { ...params, root, scaleId }, progression }, ...cs.favorites].slice(0, 50) });
    flash('Saved to favorites');
  };

  const exportOpts = { bpm, timeSignature: timeSig, root, scaleId };
  const baseName = `${settings.midiFilePrefix}_${NOTE_NAMES[root]}${getScale(scaleId).minor ? 'm' : ''}_${bpm}bpm`;
  const chordTrack = (): MidiTrackSpec => ({ name: 'Chords', notes: chordsToNotes(progression, cs.rhythm), program: getVoice(cs.voice).gmProgram });
  const bassTrack = (): MidiTrackSpec => ({ name: 'Bass', notes: cs.bass, program: 38 });

  const rollNotes = useMemo(() => chordsToNotes(progression, cs.rhythm), [progression, cs.rhythm]);
  const ghosts = useMemo(() => (cs.bass.length ? [{ notes: cs.bass, color: 'rgba(61, 220, 151, 0.7)' }] : []), [cs.bass]);

  return (
    <div className="page chords">
      <div className="page-head">
        <div>
          <h1>Chord Explorer</h1>
          <p className="sub">
            {keyLabel(root, scaleId)} · {cap(params.mood)} · {cap(params.genre)} · {progression.length} chords
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary lg" onClick={generate}>
            <Icon.chords /> Generate
          </button>
          <button className="btn lg" onClick={generate} disabled={!progression.length} title="Another progression with the same settings">
            Alternate progression
          </button>
          <button className="btn lg" onClick={saveFavorite} disabled={!progression.length}>
            ★ Save favorite
          </button>
        </div>
      </div>
      <ModuleBar
        parts={[
          ['chords', 'Chords'],
          ['bass', 'Bass'],
        ]}
        hasNotes={progression.length + cs.bass.length > 0}
        onClear={() => s.setChords({ progression: [], bass: [] })}
      />
      <VersionStrip module="chords" current={progression} onSave={() => s.addTake('chords', `Saved · ${progression.map(chordName).join(' ')}`)} />

      <div className="roulette-grid">
        <Panel title="Progression" className="controls-panel">
          <div className="ctl-row two">
            <Select label="Key" value={root} options={NOTE_NAMES.map((n, i) => ({ value: i, label: n }))} onChange={(v) => s.setKey(v, scaleId)} />
            <Select label="Scale" value={scaleId} options={SCALES.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => s.setKey(root, v)} />
          </div>
          <div className="ctl-row two">
            <Select label="Mood" value={params.mood} options={CHORD_MOODS.map((m) => ({ value: m, label: cap(m) }))} onChange={(mood) => s.setChordParams({ mood })} />
            <Select label="Genre" value={params.genre} options={GENRES.map((g) => ({ value: g, label: cap(g) }))} onChange={(genre) => s.setChordParams({ genre })} />
          </div>
          <Segmented
            label="Number of chords"
            value={params.count}
            options={[2, 3, 4, 5, 6, 8].map((n) => ({ value: n, label: String(n) }))}
            onChange={(count) => s.setChordParams({ count })}
          />
          <Segmented
            label="Chord length"
            value={params.beatsPerChord}
            options={[
              { value: bpb / 2, label: '½ bar' },
              { value: bpb, label: '1 bar' },
              { value: bpb * 2, label: '2 bars' },
            ]}
            onChange={(beatsPerChord) => {
              s.setChordParams({ beatsPerChord });
              if (progression.length) setProgression(progression.map((c) => ({ ...c, duration: beatsPerChord })));
            }}
          />
          <Slider label="Complexity" value={params.complexity} min={0} max={1} onChange={(complexity) => s.setChordParams({ complexity })} format={pct} title="More 7ths, 9ths and borrowed chords" />
          <label className="check">
            <input type="checkbox" checked={params.voiceLeading} onChange={(e) => s.setChordParams({ voiceLeading: e.target.checked })} />
            Smooth voice leading
          </label>
          <Segmented<ChordRhythm>
            label="Playback"
            value={cs.rhythm}
            options={[
              { value: 'block', label: 'Held' },
              { value: 'stabs', label: 'Stabs' },
              { value: 'arp', label: 'Arp' },
            ]}
            onChange={(rhythm) => s.setChords({ rhythm })}
          />
          <div className="ctl">
            <span className="ctl-label">Chord instrument</span>
            <div className="inline-row">
              <InstrumentSelect value={cs.voice} onChange={(voice) => s.setChords({ voice })} />
            </div>
          </div>
          <Slider label="Chord volume" value={cs.volumeDb} min={-30} max={6} step={0.5} onChange={(volumeDb) => s.setChords({ volumeDb })} format={(v) => `${v} dB`} />
        </Panel>

        <div className="editor-col">
          <Panel className="chord-panel">
            {progression.length === 0 ? (
              <div className="chord-empty">
                <p>Pick a mood and genre, then press <b>Generate</b>.</p>
              </div>
            ) : (
              <>
                <div className="chord-cards">
                  {progression.map((c, i) => {
                    const pitches = chordPitches(c);
                    return (
                      <div key={c.id} className={`chord-card ${current === i ? 'playing' : ''}`} style={{ flexGrow: c.duration }}>
                        <button className="chord-main" onClick={() => audition(c)} title="Click to hear this chord">
                          <span className="roman">
                            {romanNumeral(c, scaleId)}
                            {c.borrowed && <em title="Borrowed from another scale">borrowed</em>}
                          </span>
                          <span className="chord-name">{chordName(c)}</span>
                          <span className="chord-notes">{pitches.map((p) => noteName(p)).join(' ')}</span>
                        </button>
                        <div className="chord-ctl">
                          <button className="mini" title="Previous inversion" onClick={() => updateChord(i, { inversion: (c.inversion + chordIntervals(c).length - 1) % chordIntervals(c).length })}>
                            ‹
                          </button>
                          <span className="inv">inv {c.inversion % chordIntervals(c).length}</span>
                          <button className="mini" title="Next inversion" onClick={() => updateChord(i, { inversion: (c.inversion + 1) % chordIntervals(c).length })}>
                            ›
                          </button>
                          <button className="mini" title="Swap for a different chord" onClick={() => rerollChord(i)}>
                            ↻
                          </button>
                        </div>
                        <div className="chord-ctl">
                          <select value={c.ext} onChange={(e) => updateChord(i, { ext: e.target.value as Chord['ext'] })} title="Extension">
                            {EXTENSIONS.map((x) => (
                              <option key={x.value} value={x.value}>
                                {x.label}
                              </option>
                            ))}
                          </select>
                          <select value={c.voicing} onChange={(e) => updateChord(i, { voicing: e.target.value as Chord['voicing'] })} title="Voicing">
                            {VOICINGS.map((x) => (
                              <option key={x.value} value={x.value}>
                                {x.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="edit-bar">
                  <span className="inline">All chords:</span>
                  {(['triad', '7', '9', 'add9', 'sus2'] as const).map((x) => (
                    <button key={x} className="btn ghost sm" onClick={() => extendAll(x)}>
                      {EXTENSIONS.find((e) => e.value === x)!.label}
                    </button>
                  ))}
                  <span className="sep" />
                  {VOICINGS.map((v) => (
                    <button key={v.value} className="btn ghost sm" onClick={() => voicingAll(v.value)}>
                      {v.label}
                    </button>
                  ))}
                  <span className="sep" />
                  <button className="btn ghost sm" onClick={applyLeading}>
                    Smooth inversions
                  </button>
                </div>
              </>
            )}
            <PianoRoll
              notes={rollNotes}
              ghosts={ghosts}
              lengthBeats={Math.max(total, bpb)}
              beatsPerBar={bpb}
              grid={0.25}
              root={root}
              scaleId={scaleId}
              color="var(--accent-2)"
              showNoteNames={settings.showNoteNames}
              onCommit={() => {}}
              onPreview={(p) => engine.previewNote('preview-chords', cs.voice, p, 0.5)}
              readOnly
              maxHeight={320}
            />
          </Panel>

          <div className="bottom-row three">
            <Panel title="Build on these chords">
              <div className="build-row">
                <div>
                  <strong>Melody</strong>
                  <p className="fine">Writes a melody that lands on the chord tones, using your Melody Roulette settings.</p>
                  <div className="btn-row">
                    <button className="btn primary" onClick={() => sendMelody(true)} disabled={!progression.length}>
                      <Icon.send /> Melody → Roulette
                    </button>
                    <button className="btn" onClick={() => sendMelody(false)} disabled={!progression.length}>
                      Write it and stay here
                    </button>
                  </div>
                </div>
                <div>
                  <strong>Bassline</strong>
                  <div className="inline-row">
                    <select value={cs.bassStyle} onChange={(e) => s.setChords({ bassStyle: e.target.value as typeof cs.bassStyle })}>
                      {BASS_STYLES.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <button className="btn" onClick={makeBass} disabled={!progression.length}>
                      Generate bassline
                    </button>
                  </div>
                  {cs.bass.length > 0 && (
                    <div className="inline-row">
                      <InstrumentSelect value={cs.bassVoice} onChange={(bassVoice) => s.setChords({ bassVoice })} />
                      <button className="btn ghost sm danger" onClick={() => s.setChords({ bass: [] })}>
                        Remove
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <strong>808</strong>
                  <p className="fine">Builds an 808 pattern whose roots follow these chords.</p>
                  <button className="btn" onClick={send808} disabled={!progression.length}>
                    <Icon.bass /> 808 → 808 Lab
                  </button>
                </div>
              </div>
            </Panel>

            <Panel title="Export MIDI">
              <p className="fine">Chords export as played (held, stabs or arp).</p>
              <div className="btn-row">
                <button className="btn" disabled={!progression.length} onClick={() => downloadMidi([chordTrack()], exportOpts, `${baseName}_Chords`)}>
                  <Icon.download /> Chords
                </button>
                <button className="btn" disabled={!cs.bass.length} onClick={() => downloadMidi([bassTrack()], exportOpts, `${baseName}_Bass`)}>
                  <Icon.download /> Bassline
                </button>
                <button
                  className="btn primary"
                  disabled={!progression.length}
                  onClick={() => {
                    const tracks = [chordTrack()];
                    if (cs.bass.length) tracks.push(bassTrack());
                    if (s.roulette.layers.main.notes.length && s.roulette.followChords) tracks.push({ name: 'Melody', notes: s.roulette.layers.main.notes, program: getVoice(s.roulette.layers.main.voice).gmProgram });
                    downloadMidi(tracks, exportOpts, `${baseName}_Chords_multitrack`);
                  }}
                >
                  <Icon.download /> Chords + bass + melody
                </button>
              </div>
            </Panel>

            <Panel title="Favorites">
              {cs.favorites.length === 0 ? (
                <p className="fine">Press ★ Save favorite to keep a progression.</p>
              ) : (
                <ul className="history">
                  {cs.favorites.map((f) => (
                    <li key={f.id} className="fav-row">
                      <button
                        onClick={() => {
                          if (f.params.root !== root || f.params.scaleId !== scaleId) s.setKey(f.params.root, f.params.scaleId);
                          s.setChordParams({ ...f.params });
                          setProgression(f.progression.map((c) => ({ ...c, id: uid('c') })));
                        }}
                      >
                        <span>{f.name}</span>
                        <small>
                          {NOTE_NAMES[f.params.root]} {getScale(f.params.scaleId).name} · {cap(f.params.mood)} · {cap(f.params.genre)}
                        </small>
                      </button>
                      <button className="mini" title="Delete" onClick={() => s.setChords({ favorites: cs.favorites.filter((x) => x.id !== f.id) })}>
                        ×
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
