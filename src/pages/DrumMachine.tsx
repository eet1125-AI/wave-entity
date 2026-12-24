import { useCallback, useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import { useStore } from '../state/store';
import { engine } from '../audio/engine';
import { DRUMS, DRUM_KITS, ROLL_RATES, ROLL_STEPS, rollShape, emptyPattern, DRUM_PRESETS, generateBeat, patternToNotes, presetPattern, resizePattern, type DrumId, type DrumPattern } from '../music/drums';
import { downloadMidi } from '../export/midi';
import { Panel, Segmented, Select, Slider } from '../components/controls';
import { Icon } from '../components/Icons';
import { ModuleBar } from '../components/ModuleBar';
import { VersionStrip } from '../components/VersionStrip';
import { usePlaying } from '../components/TransportBar';
import { CountInToggle } from '../components/CountIn';
import { SelectionActions } from '../components/SelectionTools';
import { useDrumSelection } from '../components/useDrumSelection';
import { registerPadHandler } from '../audio/liveRouter';

type Tool = 'hit' | 'accent' | 'soft' | 'roll' | 'up' | 'down' | 'erase' | 'select';
const TOOLS: { value: Tool; label: string; hint: string }[] = [
  { value: 'hit', label: 'Hit', hint: 'Click to add a hit, click again to remove it. Drag to paint' },
  { value: 'accent', label: 'Accent', hint: 'Loud hit' },
  { value: 'soft', label: 'Ghost', hint: 'Quiet hit (ghost note)' },
  { value: 'roll', label: 'Roll ↕', hint: 'Press a box and drag UP for a faster roll, DOWN for slower. You see every hit appear' },
  { value: 'up', label: 'Fade in ↗', hint: 'Roll that gets louder (click again to undo)' },
  { value: 'down', label: 'Fade out ↘', hint: 'Roll that gets quieter (click again to undo)' },
  { value: 'erase', label: 'Erase', hint: 'Remove hits' },
  { value: 'select', label: '⬚ Select', hint: 'Start on an empty box and drag across hits to select them, then drag any one to move them all. Tap a hit to add or remove it' },
];
type Rate = { id: string; label: string; beats: number; perStep: number };
const REPEAT_RATES: Rate[] = [
  { id: '8', label: '1/8', beats: 0.5, perStep: 0.5 },
  { id: '16', label: '1/16', beats: 0.25, perStep: 1 },
  { id: '32', label: '1/32', beats: 0.125, perStep: 2 },
  { id: '32t', label: '1/32T', beats: 1 / 12, perStep: 3 },
  { id: '64', label: '1/64', beats: 1 / 16, perStep: 4 },
];
const rateName = (hits: number) => ROLL_RATES.find((r) => r.hits === hits)?.name ?? `${hits} hits`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const hasHits = (p: DrumPattern) => Object.values(p.vel).some((r) => r.some((v) => v > 0));

export function DrumMachine() {
  const s = useStore();
  const d = s.drums;
  const { pattern } = d;
  const bpb = s.timeSig[0] * (4 / s.timeSig[1]);
  const stepsPerBar = Math.max(4, Math.round(bpb * 4));
  const total = pattern.bars * pattern.stepsPerBar;
  const playing = usePlaying();
  const [tool, setTool] = useState<Tool>('hit');
  const [rec, setRec] = useState(false);
  const [lit, setLit] = useState<Partial<Record<DrumId, number>>>({});
  const [now, setNow] = useState(-1);
  const paint = useRef<{ vel: number; roll: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2400);
  };

  // Keep the grid in step with the time signature.
  useEffect(() => {
    if (pattern.stepsPerBar !== stepsPerBar) s.setDrums({ pattern: resizePattern(pattern, pattern.bars, stepsPerBar) });
  }, [stepsPerBar, pattern, s]);

  // Playhead: which step is sounding now.
  useEffect(() => {
    if (!playing) {
      setNow(-1);
      return;
    }
    let raf = 0;
    const tick = () => {
      const lenBeats = total / 4;
      const ahead = (Tone.getContext().lookAhead * s.bpm) / 60;
      const pos = (((engine.positionBeats() - ahead) % lenBeats) + lenBeats) % lenBeats;
      setNow(Math.floor(pos * 4) % total);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, s.bpm]);

  const setPattern = (p: DrumPattern) => s.setDrums({ pattern: p });
  const sel = useDrumSelection(pattern, tool === 'select', setPattern);
  const shown = sel.pattern;
  const setCell = (id: DrumId, i: number, vel: number, roll: number, ramp?: number) => {
    const p = useStore.getState().drums.pattern;
    const n = p.bars * p.stepsPerBar;
    const curRamp = p.ramp?.[id]?.[i] ?? 0;
    const nextRamp = ramp ?? (vel === 0 ? 0 : curRamp);
    if (p.vel[id][i] === vel && p.roll[id][i] === roll && curRamp === nextRamp) return;
    const v = [...p.vel[id]];
    const r = [...p.roll[id]];
    const rp = [...(p.ramp?.[id] ?? Array(n).fill(0))];
    v[i] = vel;
    r[i] = roll;
    rp[i] = nextRamp;
    const ramps = p.ramp ?? (Object.fromEntries(DRUMS.map((x) => [x.id, Array(n).fill(0)])) as DrumPattern['vel']);
    setPattern({ ...p, vel: { ...p.vel, [id]: v }, roll: { ...p.roll, [id]: r }, ramp: { ...ramps, [id]: rp } });
  };
  const rollDrag = useRef<{ id: DrumId; i: number; y: number; idx: number } | null>(null);
  const [bubble, setBubble] = useState<{ id: DrumId; i: number; text: string } | null>(null);
  const [laneRow, setLaneRow] = useState<DrumId>('hat');
  const laneDrag = useRef(false);

  const hit = useCallback(
    (id: DrumId, velocity = 0.9) => {
      const st = useStore.getState();
      if (engine.audioReady()) engine.liveDrum(st.drums.kit, id, velocity, st.drums.rowDb);
      else engine.previewDrum(st.drums.kit, id, velocity, st.drums.rowDb);
      setLit((l) => ({ ...l, [id]: Date.now() }));
      window.setTimeout(() => setLit((l) => ({ ...l, [id]: undefined })), 140);
      const beats = rec ? engine.recordBeats() : null;
      if (beats !== null) {
        // Live record: write the hit on the nearest 16th.
        const p = st.drums.pattern;
        const n = p.bars * p.stepsPerBar;
        const lenBeats = n / 4;
        const pos = ((beats % lenBeats) + lenBeats) % lenBeats;
        const i = Math.round(pos * 4) % n;
        const v = [...p.vel[id]];
        v[i] = Math.max(v[i], velocity * 0.9);
        useStore.getState().setDrums({ pattern: { ...p, vel: { ...p.vel, [id]: v } } });
      }
    },
    [rec],
  );

  // Stop ends the take, so the next press of Record counts you in again.
  useEffect(() => {
    if (!rec) return;
    return engine.subscribe(() => {
      if (!engine.playing && !engine.counting) setRec(false);
    });
  }, [rec]);
  const toggleRec = () => {
    if (rec && engine.counting) return engine.stop();
    setRec(!rec);
    if (!rec) void engine.record(s.settings.countIn);
  };

  // Note repeat: hold a pad and it keeps hitting at the chosen speed, in time with the beat.
  const [repeatOn, setRepeatOn] = useState(false);
  const [rateId, setRateId] = useState('32');
  const held = useRef(new Map<DrumId, () => void>());
  const recRef = useRef(rec);
  recRef.current = rec;
  const flashPad = (id: DrumId) => {
    setLit((l) => ({ ...l, [id]: Date.now() }));
    window.setTimeout(() => setLit((l) => ({ ...l, [id]: undefined })), 70);
  };
  const recordRepeat = (id: DrumId, beats: number, rate: Rate, vel: number) => {
    const p = useStore.getState().drums.pattern;
    const n = p.bars * p.stepsPerBar;
    const len = n / 4;
    const b = ((beats % len) + len) % len;
    const exact = b * 4;
    const step = Math.floor(exact + 1e-6) % n;
    if (rate.perStep < 1 && Math.abs(exact - Math.round(exact)) > 0.05) return;
    const roll = Math.max(1, Math.round(rate.perStep));
    if (p.vel[id][step] >= vel * 0.9 && p.roll[id][step] === roll) return;
    setCell(id, step, Math.max(p.vel[id][step], vel * 0.9), roll, 0);
  };
  const startRepeat = (id: DrumId, vel: number) => {
    if (held.current.has(id)) return;
    const rate = REPEAT_RATES.find((r) => r.id === rateId) ?? REPEAT_RATES[2];
    const st = useStore.getState();
    // Held during the count-in: the roll starts exactly on beat 1.
    if (engine.playing || engine.counting) {
      const t = Tone.getTransport();
      const intTicks = Math.max(1, Math.round(t.PPQ * rate.beats));
      const startTicks = Math.ceil(t.ticks / intTicks) * intTicks;
      const ev = t.scheduleRepeat(
        (time) => {
          const cur = useStore.getState().drums;
          engine.drumAt(cur.kit, id, vel, time, cur.rowDb);
          Tone.getDraw().schedule(() => flashPad(id), time);
          if (recRef.current) {
            const beats = t.getTicksAtTime(time) / t.PPQ;
            Tone.getDraw().schedule(() => recordRepeat(id, beats, rate, vel), time);
          }
        },
        `${intTicks}i`,
        `${startTicks}i`,
      );
      held.current.set(id, () => t.clear(ev));
    } else {
      engine.previewDrum(st.drums.kit, id, vel, st.drums.rowDb);
      flashPad(id);
      const ms = (rate.beats * 60000) / st.bpm;
      const timer = window.setInterval(() => {
        const cur = useStore.getState().drums;
        engine.previewDrum(cur.kit, id, vel, cur.rowDb);
        flashPad(id);
      }, ms);
      held.current.set(id, () => window.clearInterval(timer));
    }
  };
  const stopRepeat = (id: DrumId) => {
    held.current.get(id)?.();
    held.current.delete(id);
  };
  useEffect(() => {
    const h = held.current;
    return () => h.forEach((stop) => stop());
  }, []);
  const press = (id: DrumId, vel: number) => (repeatOn ? startRepeat(id, vel) : hit(id, vel));

  // MIDI keyboard / pad controller plays the pads (lights them, records, note repeat).
  const padRef = useRef({ press, stopRepeat });
  padRef.current = { press, stopRepeat };
  useEffect(() => {
    registerPadHandler({ press: (id, v) => padRef.current.press(id, v), release: (id) => padRef.current.stopRepeat(id) });
    return () => registerPadHandler(null);
  }, []);

  // Computer keys play the pads (hold a key with Note repeat on to roll).
  useEffect(() => {
    const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target as HTMLElement)) return;
      const drum = DRUMS.find((x) => x.key === e.key.toUpperCase());
      if (!drum) return;
      e.preventDefault();
      press(drum.id, e.shiftKey ? 1 : 0.85);
    };
    const onUp = (e: KeyboardEvent) => {
      const drum = DRUMS.find((x) => x.key === e.key.toUpperCase());
      if (drum) stopRepeat(drum.id);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  });

  const down = (id: DrumId, i: number, e: React.PointerEvent) => {
    if (e.button === 2) return;
    if (tool === 'select') return sel.onDown({ id, step: i }, e);
    const cur = pattern.vel[id][i];
    const curRoll = pattern.roll[id][i];
    const curRamp = pattern.ramp?.[id]?.[i] ?? 0;
    if (tool === 'roll') {
      // Drag up/down to change the roll speed; every hit shows up in the box as you go.
      const start = curRoll > 1 ? curRoll : 2;
      rollDrag.current = { id, i, y: e.clientY, idx: Math.max(0, ROLL_STEPS.indexOf(start)) };
      setCell(id, i, Math.max(cur, 0.75), start);
      setBubble({ id, i, text: rateName(start) });
      if (!engine.playing) engine.previewDrum(d.kit, id, 0.8, d.rowDb);
      return;
    }
    if (tool === 'up' || tool === 'down') {
      const want = tool === 'up' ? 1 : -1;
      if (curRamp === want && cur > 0) setCell(id, i, cur, curRoll, 0);
      else setCell(id, i, Math.max(cur, 0.85), curRoll > 1 ? curRoll : 4, want);
      return;
    }
    let next: { vel: number; roll: number };
    switch (tool) {
      case 'accent':
        next = cur === 1 ? { vel: 0, roll: 1 } : { vel: 1, roll: curRoll };
        break;
      case 'soft':
        next = cur > 0 && cur < 0.5 ? { vel: 0, roll: 1 } : { vel: 0.45, roll: curRoll };
        break;
      case 'erase':
        next = { vel: 0, roll: 1 };
        break;
      default:
        next = cur > 0 ? { vel: 0, roll: 1 } : { vel: 0.8, roll: 1 };
    }
    paint.current = next;
    setCell(id, i, next.vel, next.roll);
    if (next.vel > 0 && !engine.playing) engine.previewDrum(d.kit, id, next.vel, d.rowDb);
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const r = rollDrag.current;
      if (!r) return;
      const idx = Math.max(0, Math.min(ROLL_STEPS.length - 1, r.idx + Math.round((r.y - e.clientY) / 16)));
      const hits = ROLL_STEPS[idx];
      const p = useStore.getState().drums.pattern;
      if (p.roll[r.id][r.i] !== hits) {
        setCell(r.id, r.i, Math.max(p.vel[r.id][r.i], 0.75), hits);
        setBubble({ id: r.id, i: r.i, text: rateName(hits) });
      }
    };
    const up = () => {
      rollDrag.current = null;
      laneDrag.current = false;
      setBubble(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const enter = (id: DrumId, i: number, e: React.PointerEvent) => {
    if (paint.current && e.buttons === 1) setCell(id, i, paint.current.vel, paint.current.roll);
  };
  useEffect(() => {
    const up = () => (paint.current = null);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);
  // Right-click: cycle a roll on that step.
  const cycleRoll = (id: DrumId, i: number, e: React.MouseEvent) => {
    e.preventDefault();
    if (tool === 'select') return;
    const cur = pattern.roll[id][i];
    const nextRoll = ROLL_STEPS[(ROLL_STEPS.indexOf(cur) + 1) % ROLL_STEPS.length];
    setCell(id, i, Math.max(pattern.vel[id][i], 0.75), nextRoll);
  };

  const fillRow = (id: DrumId, every: number) => {
    const v = Array.from({ length: total }, (_, i) => (every > 0 && i % every === 0 ? (i % (every * 2) === 0 ? 0.85 : 0.7) : 0));
    setPattern({ ...pattern, vel: { ...pattern.vel, [id]: v }, roll: { ...pattern.roll, [id]: Array(total).fill(1) } });
  };

  const styleName = DRUM_PRESETS.find((p) => p.id === d.style)?.name ?? 'Trap';
  const generate = async () => {
    const g = generateBeat(d.style, pattern.bars, d.busy, undefined, stepsPerBar);
    const pre = DRUM_PRESETS.find((p) => p.id === d.style);
    s.setDrums({ pattern: g.pattern, swing: pre?.swing ?? d.swing });
    s.addTake('drums', `${styleName} beat · ${pattern.bars} bar${pattern.bars > 1 ? 's' : ''}`);
    s.setMix({ drums: true });
    if (!engine.playing) await engine.play();
  };
  const loadGroove = async () => {
    const pre = DRUM_PRESETS.find((p) => p.id === d.style) ?? DRUM_PRESETS[0];
    s.setDrums({ pattern: presetPattern(pre.id, pattern.bars, stepsPerBar), swing: pre.swing, kit: pre.kit });
    s.addTake('drums', `${pre.name} groove`);
    s.setMix({ drums: true });
    if (!engine.playing) await engine.play();
  };
  const exportMidi = () => {
    const rows = DRUMS.map((x) => x.id).filter((id) => !d.rowMute[id]);
    const notes = patternToNotes(pattern, d.swing, rows);
    if (!notes.length) return flash('Add some hits first.');
    downloadMidi([{ name: 'Drums', notes, drums: true }], { bpm: s.bpm, timeSignature: s.timeSig, root: s.root, scaleId: s.scaleId }, `${s.settings.midiFilePrefix}_drums_${styleName.replace(/\s+/g, '')}_${s.bpm}bpm`);
  };
  const pre = DRUM_PRESETS.find((p) => p.id === d.style);

  return (
    <div className="page drums">
      <div className="page-head">
        <div>
          <h1>Drum Machine</h1>
          <p className="sub">
            {DRUM_KITS.find((k) => k.value === d.kit)?.label.split(' (')[0]} kit · {styleName} · {pattern.bars} bar{pattern.bars > 1 ? 's' : ''} · {s.bpm} BPM
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary lg" onClick={generate}>
            <Icon.dice /> Generate beat
          </button>
          <button className="btn lg" onClick={loadGroove} title="Load the classic groove for this style">
            Load {styleName} groove
          </button>
        </div>
      </div>
      <ModuleBar parts={[['drums', 'Drums']]} hasNotes={hasHits(pattern)} onClear={() => setPattern(emptyPattern(pattern.bars, stepsPerBar))} clearLabel="Clear beat" />
      <VersionStrip module="drums" current={pattern} onSave={() => s.addTake('drums', `Saved · ${styleName}`)} />

      <div className="drum-grid-layout">
        <Panel title="Beat" className="controls-panel">
          <Select label="Style" value={d.style} options={DRUM_PRESETS.map((p) => ({ value: p.id, label: `${p.name} (${p.bpm} BPM)` }))} onChange={(style) => s.setDrums({ style, kit: DRUM_PRESETS.find((p) => p.id === style)?.kit ?? d.kit })} />
          {pre && pre.bpm !== s.bpm && (
            <button className="btn ghost sm" onClick={() => s.setBpm(pre.bpm)}>
              Set tempo to {pre.bpm} BPM
            </button>
          )}
          <Select label="Drum kit" value={d.kit} options={DRUM_KITS} onChange={(kit) => s.setDrums({ kit })} />
          <Segmented label="Length (bars)" value={pattern.bars} options={[1, 2, 4].map((b) => ({ value: b, label: String(b) }))} onChange={(bars) => setPattern(resizePattern(pattern, bars, stepsPerBar))} />
          <Slider label="Swing" value={d.swing} min={0} max={1} onChange={(swing) => s.setDrums({ swing })} format={pct} title="Pushes the in-between 16ths late for a laid-back bounce" />
          <Slider label="Busyness (for Generate)" value={d.busy} min={0} max={1} onChange={(busy) => s.setDrums({ busy })} format={pct} />
          <Slider label="Drum volume" value={d.volumeDb} min={-30} max={6} step={0.5} onChange={(volumeDb) => s.setDrums({ volumeDb })} format={(v) => `${v} dB`} />
          <button className="btn" onClick={exportMidi}>
            <Icon.download /> Download drum MIDI
          </button>
          <p className="fine">
            General MIDI drum notes on channel 10: drop it on Impact XT in Studio One (kick C1, snare D1, clap D#1, hat F#1, open hat A#1). The top-bar WAV button renders the drums too.
          </p>
        </Panel>

        <div className="editor-col">
          <Panel title="Pads" className="pads-panel">
            <div className="pads-top">
              <button className={`btn rec-btn ${rec ? 'on' : ''}`} onClick={toggleRec} aria-pressed={rec} title="Record: while the beat plays, pad hits are written into the grid (snapped to 16ths)">
                <span className="rec-dot" /> {rec ? 'Recording' : 'Record'}
              </button>
              <CountInToggle disabled={rec} />
              <button className={`btn repeat-btn ${repeatOn ? 'on' : ''}`} onClick={() => setRepeatOn(!repeatOn)} aria-pressed={repeatOn} title="Note repeat: hold a pad (or its key) and it keeps hitting at the speed you pick. Perfect for hi-hat rolls">
                ⟳ Note repeat
              </button>
              <div className={`seg rate-seg ${repeatOn ? '' : 'dim'}`} role="group" aria-label="Note repeat speed">
                {REPEAT_RATES.map((r) => (
                  <button key={r.id} className={rateId === r.id ? 'on' : ''} onClick={() => { setRateId(r.id); setRepeatOn(true); }}>
                    {r.label}
                  </button>
                ))}
              </div>
              <span className="fine">Tap the pads or use your keyboard: <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd> and <kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> <kbd>R</kbd>. Hold Shift for a loud hit.{repeatOn ? ' Note repeat is on: hold a pad to roll. With Record on, the roll is written into the grid.' : ''}</span>
            </div>
            <div className="pads">
              {[...DRUMS.slice(4), ...DRUMS.slice(0, 4)].map((x) => (
                <button key={x.id} className={`pad ${lit[x.id] ? 'lit' : ''}`} style={{ ['--pc' as string]: x.color }} onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); press(x.id, 0.9); }} onPointerUp={() => stopRepeat(x.id)} onPointerCancel={() => stopRepeat(x.id)} onLostPointerCapture={() => stopRepeat(x.id)}>
                  <span className="pad-name">{x.name}</span>
                  <kbd>{x.key}</kbd>
                </button>
              ))}
            </div>
          </Panel>

          <Panel title="Step grid" className="steps-panel">
            <div className="step-tools">
              {TOOLS.map((t) => (
                <button key={t.value} className={`tool-btn ${tool === t.value ? 'on' : ''}`} onClick={() => setTool(t.value)} title={t.hint}>
                  {t.label}
                </button>
              ))}
              {tool === 'select' && <SelectionActions count={sel.count} noun="hit" onAll={sel.selectAll} onDuplicate={sel.duplicate} onDelete={sel.remove} />}
              <span className="fine">{(tool === 'select' && sel.message) || TOOLS.find((t) => t.value === tool)?.hint}.</span>
            </div>
            <div className={`steps ${tool === 'select' ? 'selecting' : ''}`} style={{ ['--cols' as string]: total }} onContextMenu={(e) => e.preventDefault()}>
              {DRUMS.map((x) => {
                const muted = d.rowMute[x.id];
                const soloed = d.rowSolo.includes(x.id);
                const silent = muted || (d.rowSolo.length > 0 && !soloed);
                return (
                  <div key={x.id} className={`step-row ${silent ? 'silent' : ''}`} style={{ ['--pc' as string]: x.color }}>
                    <div className="row-head">
                      <button className="row-name" onClick={() => engine.previewDrum(d.kit, x.id, 0.9, d.rowDb)} title="Click to hear it">
                        {x.name}
                      </button>
                      <button className={`mini ${muted ? 'on' : ''}`} onClick={() => s.setDrums({ rowMute: { ...d.rowMute, [x.id]: !muted } })} title="Mute this drum">
                        M
                      </button>
                      <button className={`mini solo ${soloed ? 'on' : ''}`} onClick={() => s.setDrums({ rowSolo: soloed ? d.rowSolo.filter((r) => r !== x.id) : [...d.rowSolo, x.id] })} title="Solo this drum">
                        S
                      </button>
                      <input
                        type="range"
                        className="row-vol"
                        min={-24}
                        max={6}
                        step={0.5}
                        value={d.rowDb[x.id] ?? 0}
                        style={{ ['--pct' as string]: `${(((d.rowDb[x.id] ?? 0) + 24) / 30) * 100}%` }}
                        onChange={(e) => s.setDrums({ rowDb: { ...d.rowDb, [x.id]: Number(e.target.value) } })}
                        title={`${x.name} volume: ${d.rowDb[x.id] ?? 0} dB`}
                        aria-label={`${x.name} volume`}
                      />
                      <select className="row-fill" value="" onChange={(e) => fillRow(x.id, Number(e.target.value))} title="Quick fill" aria-label={`${x.name} quick fill`}>
                        <option value="" disabled>
                          Fill…
                        </option>
                        <option value={16}>Every bar</option>
                        <option value={8}>Every half bar</option>
                        <option value={4}>Every beat</option>
                        <option value={2}>Every 8th</option>
                        <option value={1}>Every 16th</option>
                        <option value={0}>Clear row</option>
                      </select>
                    </div>
                    <div className="row-cells">
                      {shown.vel[x.id].slice(0, total).map((v, i) => {
                        const r = shown.roll[x.id][i];
                        return (
                          <button
                            key={i}
                            className={`cell ${v > 0 ? 'on' : ''} ${v > 0 && r > 1 ? 'rolled' : ''} ${i % 4 === 0 ? 'beat' : ''} ${i % pattern.stepsPerBar === 0 ? 'bar' : ''} ${Math.floor(i / 4) % 2 ? 'odd' : ''} ${now === i ? 'now' : ''} ${sel.cellClass({ id: x.id, step: i })}`}
                            data-drum={x.id}
                            data-step={i}
                            style={v > 0 ? { ['--v' as string]: v } : undefined}
                            onPointerDown={(e) => down(x.id, i, e)}
                            onPointerEnter={(e) => enter(x.id, i, e)}
                            onContextMenu={(e) => cycleRoll(x.id, i, e)}
                            aria-label={`${x.name} step ${i + 1}${v > 0 ? ' on' : ''}`}
                          >
                            {v > 0 && r > 1 && (
                              <span className="ticks">
                                {rollShape(r, shown.ramp?.[x.id]?.[i] ?? 0).map((h, k) => (
                                  <i key={k} style={{ height: `${Math.round(18 + h * v * 82)}%` }} />
                                ))}
                              </span>
                            )}
                            {bubble && bubble.id === x.id && bubble.i === i && <span className="roll-bubble">{bubble.text}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="step-row lane" style={{ ['--pc' as string]: DRUMS.find((x) => x.id === laneRow)?.color }}>
                <div className="row-head lane-head">
                  <span className="lane-title">Rolls for</span>
                  <select value={laneRow} onChange={(e) => setLaneRow(e.target.value as DrumId)} aria-label="Roll lane drum">
                    {DRUMS.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                  <span className="fine lane-hint">Drag a bar up for more hits. ↗↘ = fade.</span>
                </div>
                <div className="row-cells">
                  {pattern.roll[laneRow].slice(0, total).map((r, i) => {
                    const v = pattern.vel[laneRow][i];
                    const ramp = pattern.ramp?.[laneRow]?.[i] ?? 0;
                    const level = v > 0 ? ROLL_STEPS.indexOf(r) : -1;
                    const setFromY = (e: React.PointerEvent) => {
                      const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const frac = 1 - (e.clientY - box.top) / box.height;
                      const idx = Math.max(0, Math.min(ROLL_STEPS.length - 1, Math.floor(frac * ROLL_STEPS.length)));
                      const hits = ROLL_STEPS[idx];
                      if (frac < 0.06 && v > 0 && r === 1) return setCell(laneRow, i, 0, 1);
                      setCell(laneRow, i, Math.max(useStore.getState().drums.pattern.vel[laneRow][i], 0.75), hits);
                    };
                    return (
                      <div key={i} className={`lane-col ${i % 4 === 0 ? 'beat' : ''} ${now === i ? 'now' : ''}`}>
                        <div
                          className="lane-bar"
                          onPointerDown={(e) => {
                            laneDrag.current = true;
                            setFromY(e);
                          }}
                          onPointerMove={(e) => laneDrag.current && e.buttons === 1 && setFromY(e)}
                          title={v > 0 ? rateName(r) : 'Click to add a hit / roll'}
                        >
                          {ROLL_STEPS.map((h, k) => (
                            <i key={h} className={k <= level ? 'lit' : ''} />
                          ))}
                          {v > 0 && r > 1 && <span className="lane-num">{r}</span>}
                        </div>
                        <button
                          className={`lane-ramp ${ramp > 0 ? 'up' : ramp < 0 ? 'down' : ''}`}
                          disabled={!(v > 0 && r > 1)}
                          onClick={() => setCell(laneRow, i, v, r, ramp === 0 ? 1 : ramp > 0 ? -1 : 0)}
                          title="Fade: even → louder → quieter"
                        >
                          {ramp > 0 ? '↗' : ramp < 0 ? '↘' : '–'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="step-row ruler">
                <div className="row-head" />
                <div className="row-cells">
                  {Array.from({ length: total }, (_, i) => (
                    <span key={i} className={`num ${i % 4 === 0 ? 'beat' : ''}`}>
                      {i % 4 === 0 ? `${Math.floor(i / pattern.stepsPerBar) + 1}.${Math.floor((i % pattern.stepsPerBar) / 4) + 1}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
