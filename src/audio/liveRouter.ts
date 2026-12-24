/**
 * Live play: sends notes from a MIDI keyboard to the right sound for the page you're on,
 * handles the sustain pedal, and records into the Melody / 808 tools when Rec is armed.
 * Sound is triggered first, straight from the MIDI callback; the screen updates after.
 */
import { engine } from './engine';
import { midiInput } from './midiInput';
import { getVoice, type VoiceId } from './voices';
import { useStore, type AppState, type LayerId } from '../state/store';
import { drumForNote, placeRecordedNote, shapeVelocity, type MidiInEvent } from '../music/midiIn';
import type { DrumId } from '../music/drums';
import { uid } from '../music/types';
import { noteName } from '../music/theory';

type RecTarget = { tool: 'melody'; layer: LayerId } | { tool: '808' };
/** Where melody notes go. */
type Target =
  | { kind: 'voice'; voice: VoiceId; volumeDb: number; rec?: RecTarget }
  | { kind: '808'; rec: RecTarget }
  | { kind: 'custom' };

/** A page can take over the keys (Sound Lab plays its own synth; the Drum Machine lights pads and records). */
export interface PadHandler {
  press: (id: DrumId, velocity: number) => void;
  release: (id: DrumId) => void;
}
export interface SynthHandler {
  noteOn: (pitch: number, velocity: number) => void;
  noteOff: (pitch: number) => void;
}

interface Held {
  device: string;
  /** What to call to let the note go. */
  off: () => void;
  pitch: number;
  /** Recording: loop position (beats) and clock time when the key went down. */
  rec?: { target: RecTarget; startBeats: number; t0: number; velocity: number; lengthBeats: number };
}

const LAYER_NAMES: Record<LayerId, string> = { main: 'Melody', counter: 'Counter', variation: 'Answer' };

export function liveTarget(s: AppState, hasSynthHandler = !!synthHandler): Target {
  const r = s.roulette;
  switch (s.section) {
    case 'roulette': {
      const l = r.layers[r.activeLayer];
      return { kind: 'voice', voice: l.voice, volumeDb: l.volumeDb, rec: { tool: 'melody', layer: r.activeLayer } };
    }
    case 'chords':
      return { kind: 'voice', voice: s.chords.voice, volumeDb: s.chords.volumeDb };
    case 'lab808':
      return { kind: '808', rec: { tool: '808' } };
    case 'mutation':
      return { kind: 'voice', voice: s.mutation.voice, volumeDb: 0 };
    case 'soundlab':
      if (hasSynthHandler) return { kind: 'custom' };
  }
  const main = r.layers.main;
  return { kind: 'voice', voice: main.voice, volumeDb: main.volumeDb };
}

/** Plain words for the MIDI panel: what your keys play right now. */
export function liveTargetLabel(s: AppState): { keys: string; drums: string } {
  const drumsPage = s.section === 'drums';
  const t = liveTarget(s);
  let keys: string;
  if (drumsPage) keys = 'Drum pads';
  else if (t.kind === '808') keys = '808 (the 808 Lab sound)';
  else if (t.kind === 'custom') keys = 'The Sound Lab synth';
  else {
    const who = s.section === 'roulette' ? LAYER_NAMES[s.roulette.activeLayer] : s.section === 'chords' ? 'Chords' : s.section === 'mutation' ? 'Mutation' : 'Melody';
    keys = `${who}: ${getVoice(t.voice).name}`;
  }
  const drums = drumsPage ? 'every key plays a pad' : s.settings.midiIn.ch10Drums ? 'pads on MIDI channel 10 play drums' : 'off on this page';
  return { keys, drums };
}

// ---- state -------------------------------------------------------------------

let padHandler: PadHandler | null = null;
let synthHandler: SynthHandler | null = null;
const held = new Map<string, Held>(); // key: device|channel|note
const sustained = new Map<string, Held>();
let pedal = false;
/** 808 is mono: the keys still down, newest last, so letting go glides back. */
const bassStack: number[] = [];

let recArmed = false;
type Listener = () => void;
const listeners = new Set<Listener>();
const notify = () => listeners.forEach((f) => f());

/** Last note, for the activity light and readout (read by the UI on its own clock). */
export const liveActivity = { at: 0, text: '', needsTap: false };

export function registerPadHandler(h: PadHandler | null) {
  padHandler = h;
}
export function registerSynthHandler(h: SynthHandler | null) {
  synthHandler = h;
}

export function subscribeLive(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const isRecArmed = () => recArmed;
export async function setRecArmed(on: boolean) {
  if (!on && engine.counting) return engine.stop(); // stopping disarms, see startLiveInput
  const started = on ? engine.record(useStore.getState().settings.countIn) : null;
  recArmed = on;
  notify();
  await started;
}

// ---- notes -------------------------------------------------------------------

function drumOn(s: AppState, note: number, velocity: number): () => void {
  const id = drumForNote(note, s.settings.midiIn.drumMap);
  if (padHandler) {
    const h = padHandler;
    h.press(id, velocity);
    return () => h.release(id);
  }
  engine.liveDrum(s.drums.kit, id, velocity, s.drums.rowDb);
  return () => {};
}

function noteOn(key: string, device: string, note: number, rawVel: number, channel: number) {
  const s = useStore.getState();
  const m = s.settings.midiIn;
  const velocity = Math.max(0.05, shapeVelocity(rawVel, m.velocity, s.settings.defaultVelocity));
  // Same key again while the pedal holds it: let the old one go first.
  const again = sustained.get(key) ?? held.get(key);
  if (again) {
    again.off();
    sustained.delete(key);
    held.delete(key);
  }
  const isDrum = s.section === 'drums' || (m.ch10Drums && channel === 9);
  if (isDrum) {
    held.set(key, { device, pitch: note, off: drumOn(s, note, velocity) });
    activity(`Pad ${drumForNote(note, m.drumMap)}`, velocity);
    return;
  }
  const pitch = Math.max(0, Math.min(127, note + 12 * m.octave));
  const t = liveTarget(s);
  let off: () => void;
  if (t.kind === 'custom' && synthHandler) {
    const h = synthHandler;
    h.noteOn(pitch, velocity);
    off = () => h.noteOff(pitch);
  } else if (t.kind === '808') {
    engine.live808On(s.lab808.sound, pitch, velocity, bassStack.length > 0);
    bassStack.push(pitch);
    off = () => {
      const i = bassStack.lastIndexOf(pitch);
      const wasTop = i === bassStack.length - 1;
      if (i >= 0) bassStack.splice(i, 1);
      if (!bassStack.length) engine.live808Off();
      else if (wasTop) engine.live808On(useStore.getState().lab808.sound, bassStack[bassStack.length - 1], velocity, true);
    };
  } else {
    const voice = t.kind === 'voice' ? t.voice : s.roulette.layers.main.voice;
    engine.liveNoteOn(voice, pitch, velocity, t.kind === 'voice' ? t.volumeDb : 0);
    off = () => engine.liveNoteOff(voice, pitch);
  }
  const h: Held = { device, pitch, off };
  const startBeats = recArmed ? engine.recordBeats() : null;
  if (startBeats !== null && t.kind !== 'custom' && t.rec) {
    const lengthBeats = t.rec.tool === '808' ? s.lab808.lengthBeats : s.roulette.lengthBeats;
    h.rec = { target: t.rec, startBeats, t0: performance.now(), velocity, lengthBeats };
  }
  held.set(key, h);
  activity(noteName(pitch), velocity);
}

/** The note has stopped sounding (key up, or pedal up): stop it and write it down if recording. */
function finish(h: Held) {
  h.off();
  const r = h.rec;
  if (!r) return;
  const s = useStore.getState();
  const heldBeats = ((performance.now() - r.t0) / 60000) * s.bpm;
  const snap = s.settings.midiIn.quantize;
  if (r.target.tool === 'melody') {
    const len = s.roulette.lengthBeats;
    const { start, duration } = placeRecordedNote(r.startBeats, heldBeats, len, snap);
    const layer = r.target.layer;
    const notes = s.roulette.layers[layer].notes;
    // Overdub, but don't stack the same pitch twice on the same spot.
    const keep = notes.filter((n) => !(n.pitch === h.pitch && Math.abs(n.start - start) < 1e-3));
    s.commitNotes(layer, [...keep, { id: uid(), pitch: h.pitch, start, duration, velocity: r.velocity }].sort((a, b) => a.start - b.start || a.pitch - b.pitch));
  } else {
    const len = s.lab808.lengthBeats;
    const { start, duration } = placeRecordedNote(r.startBeats, heldBeats, len, snap);
    const keep = s.lab808.notes.filter((n) => !(Math.abs(n.start - start) < 1e-3));
    s.set808({ notes: [...keep, { id: uid(), pitch: h.pitch, start, duration, velocity: r.velocity }].sort((a, b) => a.start - b.start) });
  }
}

function noteOff(key: string) {
  const h = held.get(key);
  if (!h) return;
  held.delete(key);
  if (pedal) sustained.set(key, h);
  else finish(h);
}

function setPedal(down: boolean) {
  pedal = down;
  if (down) return;
  const list = [...sustained.values()];
  sustained.clear();
  list.forEach(finish);
}

/** Let go of everything (unplugged keyboard, All Notes Off). */
export function liveAllOff(device?: string) {
  for (const map of [held, sustained]) {
    for (const [k, h] of [...map]) {
      if (device && h.device !== device) continue;
      map.delete(k);
      h.off();
    }
  }
  if (!device) {
    pedal = false;
    bassStack.length = 0;
    engine.liveAllOff();
  }
}

function activity(text: string, velocity: number) {
  liveActivity.at = performance.now();
  liveActivity.text = `${text} · ${Math.round(velocity * 127)}`;
  const needs = !engine.audioReady();
  if (needs !== liveActivity.needsTap) {
    liveActivity.needsTap = needs;
    notify();
  }
}

function handle(ev: MidiInEvent, device: string) {
  const key = `${device}|${ev.type === 'on' || ev.type === 'off' ? `${ev.channel}|${ev.note}` : ''}`;
  if (ev.type === 'on') noteOn(key, device, ev.note, ev.velocity, ev.channel);
  else if (ev.type === 'off') noteOff(key);
  else if (ev.type === 'sustain') setPedal(ev.down);
  else liveAllOff(device);
}

// ---- wiring ------------------------------------------------------------------

let started = false;
/** Hook MIDI input up to the app. Called once from App. */
export function startLiveInput() {
  if (started) return;
  started = true;
  midiInput.onEvent(handle);
  // Stop ends the take, so the next press of Rec counts you in again.
  engine.subscribe(() => {
    if (!recArmed || engine.playing || engine.counting) return;
    recArmed = false;
    notify();
  });
  // Release notes from a keyboard that was unplugged.
  midiInput.onChange(() => {
    const live = new Set(midiInput.listening().map((d) => d.id));
    for (const h of [...held.values(), ...sustained.values()]) if (!live.has(h.device)) liveAllOff(h.device);
  });
  // Browsers only start sound after a tap or key press; MIDI notes don't count. Any tap wakes it.
  const wake = () => {
    if (midiInput.status !== 'ready') return;
    engine.wake();
    if (liveActivity.needsTap) {
      liveActivity.needsTap = false;
      notify();
    }
  };
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('keydown', wake, true);

  const apply = (s: AppState) => {
    const m = s.settings.midiIn;
    if (m.enabled && (midiInput.status === 'off' || midiInput.status === 'denied')) {
      midiInput.select(m.device);
      void midiInput.enable();
    } else if (!m.enabled && (midiInput.status === 'ready' || midiInput.status === 'asking')) {
      liveAllOff();
      midiInput.disable();
    }
    if (midiInput.selected !== m.device) midiInput.select(m.device);
  };
  apply(useStore.getState());
  useStore.subscribe((s, prev) => {
    if (s.settings.midiIn !== prev.settings.midiIn) apply(s);
    // Load the piano samples etc. as soon as the keys would play them.
    if (midiInput.status === 'ready' && (s.section !== prev.section || s.roulette !== prev.roulette)) warm(s);
    // Rec only means something on the pages that record.
    if (recArmed && s.section !== prev.section && s.section !== 'roulette' && s.section !== 'lab808') {
      recArmed = false;
      notify();
    }
  });
  midiInput.onChange(() => {
    if (midiInput.status === 'ready') warm(useStore.getState());
  });
}

function warm(s: AppState) {
  const t = liveTarget(s);
  if (t.kind === 'voice') engine.prepareLive(t.voice);
}
