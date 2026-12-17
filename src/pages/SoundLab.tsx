import { useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import { type LayerId, useStore } from '../state/store';
import {
  FACTORY_PATCHES,
  type FilterType,
  type LfoTarget,
  type OscDef,
  type OscType,
  PATCH_CATEGORIES,
  type PatchCategory,
  PatchSynth,
  type SynthPatch,
  randomPatch,
} from '../audio/patch';
import { engine, nowLive } from '../audio/engine';
import { registerSynthHandler } from '../audio/liveRouter';
import { renderPatch, wavBytes } from '../audio/render';
import type { BitDepth } from '../audio/wav';
import { Keyboard } from '../components/Keyboard';
import { SerumPanel } from '../components/SerumPanel';
import { Panel, Segmented, Select, Slider } from '../components/controls';
import { Icon } from '../components/Icons';
import { downloadBytes, safeFileName } from '../export/midi';
import { noteName } from '../music/theory';
import { uid } from '../music/types';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const secs = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`);
const OSC_TYPES: { value: OscType; label: string }[] = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Tri' },
  { value: 'sawtooth', label: 'Saw' },
  { value: 'square', label: 'Square' },
];

export const SAMPLE_RATES = [44100, 48000, 88200, 96000];
export const BIT_DEPTHS: { value: BitDepth; label: string }[] = [
  { value: 16, label: '16-bit' },
  { value: 24, label: '24-bit' },
  { value: 32, label: '32-bit float' },
];

export function SoundLab() {
  const s = useStore();
  const { soundLab: lab, root, audioExport } = s;
  const patch = lab.patch;
  const synthRef = useRef<PatchSynth | null>(null);
  const [rendering, setRendering] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState(patch.name);
  const [openCat, setOpenCat] = useState<PatchCategory>(patch.category);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2600);
  };

  // One live synth for the keyboard, rebuilt only when the page mounts.
  useEffect(() => {
    const synth = new PatchSynth(useStore.getState().soundLab.patch);
    engine.attach(synth);
    synthRef.current = synth;
    return () => {
      synth.releaseAll();
      window.setTimeout(() => synth.dispose(), 4000);
      synthRef.current = null;
    };
  }, []);
  useEffect(() => synthRef.current?.setPatch(patch), [patch]);
  // A MIDI keyboard plays this synth while you're on this page.
  useEffect(() => {
    registerSynthHandler({
      noteOn: (m, v) => synthRef.current?.noteOn(m, nowLive(), v),
      noteOff: (m) => synthRef.current?.noteOff(m, nowLive()),
    });
    return () => registerSynthHandler(null);
  }, []);
  useEffect(() => setNameDraft(patch.name), [patch.id, patch.name]);

  const set = (p: Partial<SynthPatch>) => s.setPatch({ ...patch, ...p });
  const setOsc = (which: 'osc1' | 'osc2', p: Partial<OscDef>) => set({ [which]: { ...patch[which], ...p } } as Partial<SynthPatch>);
  const setF = (p: Partial<SynthPatch['filter']>) => set({ filter: { ...patch.filter, ...p } });
  const setAmp = (p: Partial<SynthPatch['amp']>) => set({ amp: { ...patch.amp, ...p } });
  const setFenv = (p: Partial<SynthPatch['fenv']>) => set({ fenv: { ...patch.fenv, ...p } });
  const setLfo = (p: Partial<SynthPatch['lfo']>) => set({ lfo: { ...patch.lfo, ...p } });
  const setPenv = (p: Partial<SynthPatch['pitchEnv']>) => set({ pitchEnv: { ...patch.pitchEnv, ...p } });
  const setFx = (p: Partial<SynthPatch['fx']>) => set({ fx: { ...patch.fx, ...p } });

  const bassy = patch.category.includes('Bass');
  const audition = async () => {
    await engine.start();
    const base = bassy ? 33 + ((root - 9 + 12) % 12) : 57 + ((root - 9 + 12) % 12);
    const notes = bassy ? [base] : [base, base + 3, base + 7];
    const syn = synthRef.current;
    if (!syn) return;
    const t = Tone.now() + 0.02;
    notes.forEach((n) => syn.triggerAttackRelease(440 * Math.pow(2, (n - 69) / 12), 0.9, t, 0.85));
  };

  const load = (p: SynthPatch) => {
    s.setPatch({ ...p, id: p.id.startsWith('f-') ? `edit-${uid('p')}` : p.id, name: p.name });
    setOpenCat(p.category);
    window.setTimeout(audition, 60);
  };

  const randomize = (chaos: number) => {
    const p = randomPatch(patch.category, chaos);
    s.setPatch({ ...p, id: `edit-${uid('p')}` });
    window.setTimeout(audition, 60);
  };

  const saved = lab.userPatches.find((u) => u.id === patch.id);
  const saveNew = () => {
    const p = { ...patch, id: uid('u'), name: nameDraft.trim() || patch.name };
    s.setSoundLab({ userPatches: [p, ...lab.userPatches], patch: p });
    flash(`Saved "${p.name}". It's now under My Sounds in every instrument menu.`);
  };
  const update = () => {
    if (!saved) return saveNew();
    const p = { ...patch, name: nameDraft.trim() || patch.name };
    s.setSoundLab({ userPatches: lab.userPatches.map((u) => (u.id === p.id ? p : u)), patch: p });
    flash('Sound updated');
  };
  const remove = (id: string) => s.setSoundLab({ userPatches: lab.userPatches.filter((u) => u.id !== id) });

  const useOn = (target: string) => {
    if (!saved) return flash('Save the sound first, then assign it.');
    const voice = `custom:${saved.id}` as const;
    if (target === 'main' || target === 'counter' || target === 'variation') s.updateLayer(target as LayerId, { voice });
    else if (target === 'chords') s.setChords({ voice });
    else if (target === 'bass') s.setChords({ bassVoice: voice });
    else if (target === 'mutation') s.setMutation({ voice });
    flash('Assigned. Press play to hear it in the session.');
  };

  const renderWav = async () => {
    setRendering(true);
    try {
      const n = lab.renderNote;
      const pitches = lab.renderChord === 'minor' ? [n, n + 3, n + 7] : lab.renderChord === 'major' ? [n, n + 4, n + 7] : lab.renderChord === 'power' ? [n, n + 7, n + 12] : [n];
      const ch = await renderPatch(patch, pitches, lab.renderSeconds, audioExport.sampleRate);
      const bytes = wavBytes(ch, audioExport.sampleRate, audioExport.bitDepth);
      downloadBytes(bytes, `${safeFileName(patch.name)}_${noteName(n)}_${audioExport.sampleRate / 1000}k_${audioExport.bitDepth}bit.wav`, 'audio/wav');
      flash(`Rendered ${(ch[0].length / audioExport.sampleRate).toFixed(1)} s WAV`);
    } catch (err) {
      console.error(err);
      flash('Render failed. Try a shorter length.');
    } finally {
      setRendering(false);
    }
  };

  const factoryIn = (c: PatchCategory) => FACTORY_PATCHES.filter((p) => p.category === c);
  const userIn = (c: PatchCategory) => lab.userPatches.filter((p) => p.category === c);

  const oscPanel = (which: 'osc1' | 'osc2', title: string) => {
    const o = patch[which];
    return (
      <div className={`osc-block ${o.on ? '' : 'off'}`}>
        <div className="osc-head">
          <label className="check">
            <input type="checkbox" checked={o.on} onChange={(e) => setOsc(which, { on: e.target.checked, level: e.target.checked && o.level === 0 ? 0.6 : o.level })} />
            <b>{title}</b>
          </label>
          <Segmented value={o.type} options={OSC_TYPES} onChange={(type) => setOsc(which, { type })} />
        </div>
        <div className="knob-grid">
          <Slider label="Octave" value={o.octave} min={-2} max={2} step={1} onChange={(octave) => setOsc(which, { octave })} format={(v) => (v > 0 ? `+${v}` : String(v))} />
          <Slider label="Semitone" value={o.semi} min={-12} max={12} step={1} onChange={(semi) => setOsc(which, { semi })} format={(v) => (v > 0 ? `+${v}` : String(v))} />
          <Slider label="Detune" value={o.detune} min={-50} max={50} step={1} onChange={(detune) => setOsc(which, { detune })} format={(v) => `${Math.round(v)} ct`} />
          <Slider label="Level" value={o.level} min={0} max={1} onChange={(level) => setOsc(which, { level })} format={pct} />
          <Slider label="Unison voices" value={o.unison} min={1} max={7} step={1} onChange={(unison) => setOsc(which, { unison })} format={String} />
          <Slider label="Unison spread" value={o.spread} min={0} max={60} step={1} onChange={(spread) => setOsc(which, { spread })} format={(v) => `${Math.round(v)} ct`} />
        </div>
      </div>
    );
  };

  return (
    <div className="page soundlab">
      <div className="page-head">
        <div>
          <h1>Sound Lab</h1>
          <p className="sub">
            {patch.name} · {patch.category}
            {saved ? ' · saved' : ''}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn lg" onClick={audition}>
            <Icon.play /> Audition
          </button>
          <button className="btn primary lg" onClick={() => randomize(0.3)} title={`A random ${patch.category} that still makes sense`}>
            <Icon.dice /> Randomize
          </button>
          <button className="btn lg surprise" onClick={() => randomize(1)} title="Unusual parameter combinations">
            <Icon.spark /> Chaos
          </button>
        </div>
      </div>

      <div className="soundlab-grid">
        <Panel title="Sounds" className="preset-panel">
          <ul className="cat-list">
            {PATCH_CATEGORIES.map((c) => (
              <li key={c}>
                <button className={`cat ${openCat === c ? 'open' : ''} ${patch.category === c ? 'current' : ''}`} onClick={() => setOpenCat(openCat === c ? ('' as PatchCategory) : c)}>
                  {c}
                  <small>{factoryIn(c).length + userIn(c).length}</small>
                </button>
                {openCat === c && (
                  <ul className="preset-list">
                    {userIn(c).map((p) => (
                      <li key={p.id} className="mine">
                        <button className={patch.id === p.id ? 'on' : ''} onClick={() => load(p)}>
                          ★ {p.name}
                        </button>
                        <button className="mini" title="Delete sound" onClick={() => remove(p.id)}>
                          ×
                        </button>
                      </li>
                    ))}
                    {factoryIn(c).map((p) => (
                      <li key={p.id}>
                        <button className={patch.name === p.name && !saved ? 'on' : ''} onClick={() => load(p)}>
                          {p.name}
                        </button>
                      </li>
                    ))}
                    <li>
                      <button
                        className="new"
                        onClick={() => {
                          const p = randomPatch(c, 0.25);
                          s.setPatch({ ...p, id: `edit-${uid('p')}` });
                          window.setTimeout(audition, 60);
                        }}
                      >
                        + Random {c}
                      </button>
                    </li>
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </Panel>

        <div className="editor-col">
          <div className="macro-row">
            <Panel className="macro">
              <Slider label="Sound intensity" value={patch.intensity} min={0} max={1} onChange={(intensity) => set({ intensity })} format={pct} title="One knob for brightness, drive and bite" />
              <Slider label="Volume" value={patch.volume} min={-36} max={0} step={0.5} onChange={(volume) => set({ volume })} format={(v) => `${v} dB`} />
              <Select label="Category" value={patch.category} options={PATCH_CATEGORIES.map((c) => ({ value: c, label: c }))} onChange={(category) => set({ category })} />
            </Panel>
            <Panel className="save-panel" title="Save">
              <div className="inline-row">
                <input className="text" value={nameDraft} onChange={(e) => setNameDraft(e.target.value.slice(0, 40))} placeholder="Sound name" />
                {saved && (
                  <button className="btn" onClick={update}>
                    Update
                  </button>
                )}
                <button className="btn primary" onClick={saveNew}>
                  Save {saved ? 'as new' : ''}
                </button>
              </div>
              <div className="inline-row">
                <span className="fine">Use on:</span>
                <select defaultValue="" onChange={(e) => { if (e.target.value) useOn(e.target.value); e.target.value = ''; }} disabled={!saved}>
                  <option value="">Choose a track…</option>
                  <option value="main">Melody</option>
                  <option value="counter">Counter-melody</option>
                  <option value="variation">Answer</option>
                  <option value="chords">Chords</option>
                  <option value="bass">Bassline</option>
                  <option value="mutation">Mutation preview</option>
                </select>
              </div>
            </Panel>
          </div>

          <div className="synth-grid">
            <Panel title="Oscillators">
              {oscPanel('osc1', 'Osc 1')}
              {oscPanel('osc2', 'Osc 2')}
              <div className="knob-grid">
                <Slider label="Sub oscillator" value={patch.sub} min={0} max={1} onChange={(sub) => set({ sub })} format={pct} />
                <Slider label="Noise" value={patch.noise} min={0} max={1} onChange={(noise) => set({ noise })} format={pct} />
              </div>
            </Panel>

            <Panel title="Filter">
              <Segmented<FilterType>
                value={patch.filter.type}
                options={[
                  { value: 'lowpass', label: 'Low-pass' },
                  { value: 'bandpass', label: 'Band-pass' },
                  { value: 'highpass', label: 'High-pass' },
                ]}
                onChange={(type) => setF({ type })}
              />
              <div className="knob-grid">
                <Slider label="Cutoff" value={Math.log2(patch.filter.cutoff)} min={Math.log2(40)} max={Math.log2(16000)} step={0.01} onChange={(v) => setF({ cutoff: Math.round(Math.pow(2, v)) })} format={(v) => hz(Math.pow(2, v))} />
                <Slider label="Resonance" value={patch.filter.resonance} min={0.1} max={20} step={0.1} onChange={(resonance) => setF({ resonance })} format={(v) => v.toFixed(1)} />
                <Slider label="Filter envelope" value={patch.filter.envAmount} min={0} max={1} onChange={(envAmount) => setF({ envAmount })} format={pct} />
              </div>
              <h4>Filter envelope</h4>
              <div className="knob-grid four">
                <Slider label="A" value={patch.fenv.attack} min={0.001} max={4} step={0.001} onChange={(attack) => setFenv({ attack })} format={secs} />
                <Slider label="D" value={patch.fenv.decay} min={0.01} max={4} step={0.01} onChange={(decay) => setFenv({ decay })} format={secs} />
                <Slider label="S" value={patch.fenv.sustain} min={0} max={1} onChange={(sustain) => setFenv({ sustain })} format={pct} />
                <Slider label="R" value={patch.fenv.release} min={0.01} max={4} step={0.01} onChange={(release) => setFenv({ release })} format={secs} />
              </div>
            </Panel>

            <Panel title="Amp envelope">
              <div className="knob-grid four">
                <Slider label="Attack" value={patch.amp.attack} min={0.001} max={4} step={0.001} onChange={(attack) => setAmp({ attack })} format={secs} />
                <Slider label="Decay" value={patch.amp.decay} min={0.01} max={4} step={0.01} onChange={(decay) => setAmp({ decay })} format={secs} />
                <Slider label="Sustain" value={patch.amp.sustain} min={0} max={1} onChange={(sustain) => setAmp({ sustain })} format={pct} />
                <Slider label="Release" value={patch.amp.release} min={0.01} max={5} step={0.01} onChange={(release) => setAmp({ release })} format={secs} />
              </div>
              <h4>Pitch</h4>
              <div className="knob-grid">
                <Slider label="Pitch envelope" value={patch.pitchEnv.amount} min={-24} max={24} step={0.5} onChange={(amount) => setPenv({ amount })} format={(v) => `${v > 0 ? '+' : ''}${v} st`} title="Starts this many semitones away and sweeps to the note (808 knock, lasers)" />
                <Slider label="Pitch env time" value={patch.pitchEnv.time} min={0.005} max={3} step={0.005} onChange={(time) => setPenv({ time })} format={secs} />
              </div>
              <div className="inline-row">
                <label className="check">
                  <input type="checkbox" checked={patch.mono} onChange={(e) => set({ mono: e.target.checked })} />
                  Mono (glide between overlapping notes)
                </label>
              </div>
              {patch.mono && <Slider label="Glide time" value={patch.glide} min={0.005} max={0.5} step={0.005} onChange={(glide) => set({ glide })} format={secs} />}
            </Panel>

            <Panel title="LFO modulation">
              <Segmented<LfoTarget>
                value={patch.lfo.target}
                options={[
                  { value: 'off', label: 'Off' },
                  { value: 'cutoff', label: 'Filter' },
                  { value: 'pitch', label: 'Pitch' },
                  { value: 'amp', label: 'Volume' },
                ]}
                onChange={(target) => setLfo({ target })}
              />
              <div className="knob-grid">
                <Slider label="Rate" value={patch.lfo.rate} min={0.05} max={16} step={0.05} onChange={(rate) => setLfo({ rate })} format={(v) => `${v.toFixed(2)} Hz`} />
                <Slider label="Depth" value={patch.lfo.depth} min={0} max={1} onChange={(depth) => setLfo({ depth })} format={pct} />
              </div>
              <Segmented value={patch.lfo.shape} options={OSC_TYPES} onChange={(shape) => setLfo({ shape })} />
            </Panel>

            <Panel title="Effects" className="fx-panel">
              <div className="knob-grid">
                <Slider label="Distortion" value={patch.fx.distortion} min={0} max={1} onChange={(distortion) => setFx({ distortion })} format={pct} />
                <Slider label="Saturation" value={patch.fx.saturation} min={0} max={1} onChange={(saturation) => setFx({ saturation })} format={pct} />
                <Slider label="Chorus" value={patch.fx.chorus} min={0} max={1} onChange={(chorus) => setFx({ chorus })} format={pct} />
                <Slider label="Delay mix" value={patch.fx.delay} min={0} max={0.8} onChange={(delay) => setFx({ delay })} format={pct} />
                <Slider label="Delay time" value={patch.fx.delayTime} min={0.05} max={1} step={0.01} onChange={(delayTime) => setFx({ delayTime })} format={secs} />
                <Slider label="Delay feedback" value={patch.fx.delayFeedback} min={0} max={0.85} onChange={(delayFeedback) => setFx({ delayFeedback })} format={pct} />
                <Slider label="Reverb mix" value={patch.fx.reverb} min={0} max={1} onChange={(reverb) => setFx({ reverb })} format={pct} />
                <Slider label="Reverb size" value={patch.fx.reverbSize} min={0.5} max={10} step={0.1} onChange={(reverbSize) => setFx({ reverbSize })} format={(v) => `${v.toFixed(1)} s`} />
              </div>
            </Panel>

            <Panel title="Download as WAV" className="wav-panel">
              <div className="knob-grid">
                <Select label="Note" value={lab.renderNote} options={Array.from({ length: 61 }, (_, i) => 24 + i).map((m) => ({ value: m, label: noteName(m) }))} onChange={(renderNote) => s.setSoundLab({ renderNote })} />
                <Select
                  label="Play as"
                  value={lab.renderChord}
                  options={[
                    { value: 'note', label: 'Single note' },
                    { value: 'minor', label: 'Minor chord' },
                    { value: 'major', label: 'Major chord' },
                    { value: 'power', label: 'Power chord' },
                  ]}
                  onChange={(renderChord) => s.setSoundLab({ renderChord })}
                />
                <Slider label="Hold" value={lab.renderSeconds} min={0.1} max={8} step={0.1} onChange={(renderSeconds) => s.setSoundLab({ renderSeconds })} format={(v) => `${v.toFixed(1)} s`} />
                <Select label="Sample rate" value={audioExport.sampleRate} options={SAMPLE_RATES.map((r) => ({ value: r, label: `${(r / 1000).toFixed(1)} kHz` }))} onChange={(sampleRate) => s.setAudioExport({ sampleRate })} />
                <Select label="Bit depth" value={audioExport.bitDepth} options={BIT_DEPTHS} onChange={(bitDepth) => s.setAudioExport({ bitDepth })} />
              </div>
              <button className="btn primary" onClick={renderWav} disabled={rendering}>
                <Icon.download /> {rendering ? 'Rendering…' : 'Render WAV'}
              </button>
              <p className="fine">Renders the sound with its effects tail, normalized, ready to drop into Studio One or a sampler.</p>
            </Panel>
            <SerumPanel patch={patch} />
          </div>
        </div>
      </div>

      <div className="kb-dock">
        <Keyboard
          octave={lab.keyboardOctave}
          rootPc={root}
          onOctave={(keyboardOctave) => s.setSoundLab({ keyboardOctave })}
          onNoteOn={async (m) => {
            await engine.start();
            synthRef.current?.noteOn(m, nowLive());
          }}
          onNoteOff={(m) => synthRef.current?.noteOff(m, nowLive())}
        />
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
