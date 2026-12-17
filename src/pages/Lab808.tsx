import { MidiRecButton, useMidiReady } from '../components/MidiPanel';
import { ModuleBar } from '../components/ModuleBar';
import { VersionStrip } from '../components/VersionStrip';
import { useState } from 'react';
import { useStore } from '../state/store';
import { STYLES_808, type Style808Id, styleSound } from '../audio/bass808';
import { enforceMono, generate808, vary808 } from '../music/pattern808';
import { chordSlots, progressionLength } from '../music/chords';
import { NOTE_NAMES, SCALES, getScale, keyLabel, noteName } from '../music/theory';
import { StepSequencer } from '../components/StepSequencer';
import { Panel, Segmented, Select, Slider } from '../components/controls';
import { Icon } from '../components/Icons';
import { engine } from '../audio/engine';
import { downloadMidi } from '../export/midi';
import type { Note } from '../music/types';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const ms = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);

export function Lab808() {
  const s = useStore();
  const midiReady = useMidiReady();
  const { lab808: lab, root, scaleId, bpm, timeSig, settings, chords } = s;
  const { params, sound, notes, lengthBeats } = lab;
  const bpb = timeSig[0] * (4 / timeSig[1]);
  const [selected, setSelected] = useState<string | null>(null);
  const [slidesAsOverlap, setSlidesAsOverlap] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2600);
  };
  const hasChords = chords.progression.length > 0;
  const following = lab.followChords && hasChords;
  const low = 12 * (params.octave + 1) - 3;
  const high = low + 21;

  const generate = async () => {
    const g = generate808({
      ...params,
      root,
      scaleId,
      beatsPerBar: bpb,
      chords: following ? chordSlots(chords.progression) : undefined,
      seed: undefined,
    });
    s.set808({ notes: g.notes, lengthBeats: g.lengthBeats });
    s.addTake('b808', `${styleName} · ${g.lengthBeats / bpb} bars`);
    s.setMix({ b808: true });
    setSelected(null);
    if (!engine.playing) await engine.play();
  };

  const variation = () => {
    if (!notes.length) return generate();
    s.set808({ notes: vary808(notes, { ...params, root, scaleId }, lengthBeats, 0.5) });
    s.addTake('b808', `Variation · ${styleName}`);
  };

  const commit = (n: Note[]) => s.set808({ notes: enforceMono(n, lengthBeats) });

  const setBars = (bars: number) => {
    s.set808Params({ bars });
    const newLen = bars * bpb;
    if (!notes.length) return s.set808({ lengthBeats: newLen });
    // Longer: repeat the pattern. Shorter: cut it.
    let out: Note[] = [];
    if (newLen > lengthBeats) {
      for (let off = 0; off < newLen; off += lengthBeats) out = out.concat(notes.map((n) => ({ ...n, id: `${n.id}-${off}`, start: n.start + off })).filter((n) => n.start < newLen));
    } else out = notes.filter((n) => n.start < newLen);
    s.set808({ notes: enforceMono(out, newLen), lengthBeats: newLen });
  };

  const setStyle = (style: Style808Id) => {
    s.set808Params({ style });
    s.set808Sound(styleSound(style, sound.volume));
    engine.preview808('808', styleSound(style, sound.volume), 12 * (params.octave + 1) + ((root - 0 + 12) % 12), 0.8);
  };

  const sel = notes.find((n) => n.id === selected) ?? null;
  const editSel = (patch: Partial<Note>) => {
    if (!sel) return;
    commit(notes.map((n) => (n.id === sel.id ? { ...n, ...patch } : n)));
    if (patch.pitch !== undefined) engine.preview808('808', sound, patch.pitch, 0.4);
  };

  const exportMidi = () => {
    if (!notes.length) return flash('Generate or draw an 808 pattern first.');
    downloadMidi(
      [{ name: '808', notes, program: 38, legatoSlides: slidesAsOverlap }],
      { bpm, timeSignature: timeSig, root, scaleId },
      `${settings.midiFilePrefix}_808_${NOTE_NAMES[root]}${getScale(scaleId).minor ? 'm' : ''}_${bpm}bpm`,
    );
    flash('Saved 808 MIDI');
  };

  const styleName = STYLES_808.find((x) => x.id === params.style)?.name ?? '';

  return (
    <div className="page lab808">
      <div className="page-head">
        <div>
          <h1>808 Laboratory</h1>
          <p className="sub">
            {keyLabel(root, scaleId)} · {styleName} · {lengthBeats / bpb} bar{lengthBeats / bpb > 1 ? 's' : ''}
            {following ? ' · following chords' : ''}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary lg" onClick={generate}>
            <Icon.bass /> Generate 808
          </button>
          <button className="btn lg" onClick={variation} disabled={!notes.length}>
            Variation
          </button>
        </div>
      </div>
      <ModuleBar parts={[['b808', '808']]} hasNotes={notes.length > 0} onClear={() => s.set808({ notes: [] })} clearLabel="Clear pattern" />
      <VersionStrip module="b808" current={notes} onSave={() => s.addTake('b808', `Saved · ${styleName}`)} />

      <div className="lab-grid">
        <Panel title="Pattern" className="controls-panel">
          <Select
            label="808 style"
            value={params.style}
            options={STYLES_808.map((x) => ({ value: x.id, label: x.name }))}
            onChange={setStyle}
          />
          <div className="ctl-row two">
            <Select label="Key" value={root} options={NOTE_NAMES.map((n, i) => ({ value: i, label: n }))} onChange={(v) => s.setKey(v, scaleId)} />
            <Select label="Scale" value={scaleId} options={SCALES.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => s.setKey(root, v)} />
          </div>
          <Segmented label="Bars" value={params.bars} options={[1, 2, 4, 8].map((b) => ({ value: b, label: String(b) }))} onChange={setBars} />
          <Segmented
            label="Octave"
            value={params.octave}
            options={[
              { value: 0, label: 'Sub (C0)' },
              { value: 1, label: 'Low (C1)' },
              { value: 2, label: 'Mid (C2)' },
            ]}
            onChange={(octave) => {
              const shift = (octave - params.octave) * 12;
              s.set808Params({ octave });
              if (notes.length) s.set808({ notes: notes.map((n) => ({ ...n, pitch: n.pitch + shift })) });
            }}
          />
          <Slider label="Note density" value={params.density} min={0} max={1} onChange={(density) => s.set808Params({ density })} format={pct} />
          <Slider label="Slides & glides" value={params.slides} min={0} max={1} onChange={(slides) => s.set808Params({ slides })} format={pct} />
          <Slider label="Rests & variation" value={params.variation} min={0} max={1} onChange={(variation) => s.set808Params({ variation })} format={pct} />
          <label className={`check ${hasChords ? '' : 'disabled'}`} title={hasChords ? '' : 'Generate chords in the Chord Explorer first'}>
            <input type="checkbox" disabled={!hasChords} checked={following} onChange={(e) => s.set808({ followChords: e.target.checked })} />
            Follow Chord Explorer roots
            {hasChords && <small> ({Math.round(progressionLength(chords.progression) / bpb)} bars of chords)</small>}
          </label>
        </Panel>

        <div className="editor-col">
          <Panel className="seq-panel" actions={midiReady ? <MidiRecButton what="the 808 pattern" /> : undefined}>
            <StepSequencer
              notes={notes}
              lengthBeats={lengthBeats}
              beatsPerBar={bpb}
              root={root}
              scaleId={scaleId}
              lowPitch={low}
              highPitch={high}
              selectedId={selected}
              onSelect={setSelected}
              onCommit={commit}
              onPreview={(p) => engine.preview808('808', sound, p, 0.35)}
            />
            <div className="inspector">
              {sel ? (
                <>
                  <span className="insp-title">
                    Step {Math.round(sel.start / 0.25) + 1} · <b>{noteName(sel.pitch)}</b>
                  </span>
                  <button className="btn ghost sm" onClick={() => editSel({ pitch: sel.pitch - 1 })}>−1 st</button>
                  <button className="btn ghost sm" onClick={() => editSel({ pitch: sel.pitch + 1 })}>+1 st</button>
                  <button className="btn ghost sm" onClick={() => editSel({ pitch: sel.pitch - 12 })}>Oct −</button>
                  <button className="btn ghost sm" onClick={() => editSel({ pitch: sel.pitch + 12 })}>Oct +</button>
                  <span className="sep" />
                  <button className="btn ghost sm" onClick={() => editSel({ duration: Math.max(0.25, sel.duration - 0.25) })}>Shorter</button>
                  <button className="btn ghost sm" onClick={() => editSel({ duration: Math.min(lengthBeats - sel.start, sel.duration + 0.25) })}>Longer</button>
                  <button className={`btn sm ${sel.slide ? 'primary' : 'ghost'}`} onClick={() => editSel({ slide: !sel.slide })} disabled={sel.start === 0}>
                    Slide {sel.slide ? 'on' : 'off'}
                  </button>
                  <label className="inline">
                    Vel
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.01}
                      value={sel.velocity}
                      style={{ ['--pct' as string]: `${sel.velocity * 100}%`, width: 90 }}
                      onChange={(e) => editSel({ velocity: Number(e.target.value) })}
                    />
                  </label>
                  <button className="btn ghost sm danger" onClick={() => { commit(notes.filter((n) => n.id !== sel.id)); setSelected(null); }}>
                    Delete
                  </button>
                </>
              ) : (
                <span className="fine">
                  Click a cell to add a note (clicking another row on the same step changes its pitch). Drag a note's right edge to change length, click the S below a note to
                  slide into it, double-click to delete.
                </span>
              )}
            </div>
          </Panel>

          <div className="bottom-row">
            <Panel
              title="808 sound"
              actions={
                <button className="btn ghost sm" onClick={() => engine.preview808('808', sound, 12 * (params.octave + 1) + root, 1)}>
                  ▶ Test
                </button>
              }
            >
              <div className="sound-grid">
                <Slider label="Attack" value={sound.attack} min={0.001} max={0.2} step={0.001} onChange={(attack) => s.set808Sound({ attack })} format={ms} />
                <Slider label="Decay" value={sound.decay} min={0.05} max={3} onChange={(decay) => s.set808Sound({ decay })} format={ms} />
                <Slider label="Sustain" value={sound.sustain} min={0} max={1} onChange={(sustain) => s.set808Sound({ sustain })} format={pct} />
                <Slider label="Release" value={sound.release} min={0.02} max={2} onChange={(release) => s.set808Sound({ release })} format={ms} />
                <Slider label="Distortion" value={sound.distortion} min={0} max={1} onChange={(distortion) => s.set808Sound({ distortion })} format={pct} />
                <Slider label="Saturation" value={sound.saturation} min={0} max={1} onChange={(saturation) => s.set808Sound({ saturation })} format={pct} />
                <Slider label="Glide time" value={sound.glide} min={0.01} max={0.5} step={0.005} onChange={(glide) => s.set808Sound({ glide })} format={ms} />
                <Slider label="Punch" value={sound.punch} min={0} max={1} onChange={(punch) => s.set808Sound({ punch })} format={pct} />
                <Slider label="Sub character" value={sound.sub} min={0} max={1} onChange={(sub) => s.set808Sound({ sub })} format={(v) => (v < 0.15 ? 'Pure sub' : v > 0.7 ? 'Gritty' : pct(v))} title="0 = pure sine sub, higher = more harmonics so it cuts through on small speakers" />
                <Slider label="Tone (filter)" value={sound.tone} min={150} max={8000} step={10} onChange={(tone) => s.set808Sound({ tone })} format={(v) => `${Math.round(v)} Hz`} />
                <Slider label="Pitch variation" value={sound.pitchVar} min={0} max={1} onChange={(pitchVar) => s.set808Sound({ pitchVar })} format={pct} title="Subtle random detune on each hit" />
                <Slider label="Reese layer" value={sound.reese} min={0} max={1} onChange={(reese) => s.set808Sound({ reese })} format={pct} />
                <Slider label="Volume" value={sound.volume} min={-24} max={6} step={0.5} onChange={(volume) => s.set808Sound({ volume })} format={(v) => `${v} dB`} />
              </div>
            </Panel>

            <Panel title="Export MIDI">
              <p className="fine">Notes, lengths, velocities and slides. Load it on an 808 sampler or Serum in mono/legato mode with portamento for the glides.</p>
              <label className="check">
                <input type="checkbox" checked={slidesAsOverlap} onChange={(e) => setSlidesAsOverlap(e.target.checked)} />
                Write slides as overlapping notes (triggers glide in legato mode)
              </label>
              <button className="btn primary" onClick={exportMidi} disabled={!notes.length}>
                <Icon.download /> 808 pattern (.mid)
              </button>
              <div className="mix-hint">
                <span className="fine">Plays together with your melody, chords and bass. Use Mute and Solo above, or the mix buttons in the top bar.</span>
              </div>
            </Panel>
          </div>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
