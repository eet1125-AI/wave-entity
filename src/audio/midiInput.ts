/**
 * Web MIDI input: finds plugged-in keyboards and pad controllers, follows hot-plugging,
 * and hands every note to the listeners straight from the MIDI callback (no React in between).
 */
import { parseMidiMessage, type MidiInEvent } from '../music/midiIn';

export type MidiInStatus = 'unsupported' | 'off' | 'asking' | 'denied' | 'ready';

export interface MidiDevice {
  id: string;
  name: string;
  /** The browser couldn't open it: another program (Studio One, Arturia MIDI Control Center…) has it. */
  busy: boolean;
}

type EventListener = (ev: MidiInEvent, deviceId: string) => void;
type ChangeListener = () => void;

export function midiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function' && (typeof window === 'undefined' || window.isSecureContext !== false);
}

class MidiInputManager {
  status: MidiInStatus = midiSupported() ? 'off' : 'unsupported';
  devices: MidiDevice[] = [];
  /** 'all' listens to every keyboard at once. */
  selected = 'all';
  private access: MIDIAccess | null = null;
  private attached = new Map<string, MIDIInput>();
  private events = new Set<EventListener>();
  private changes = new Set<ChangeListener>();
  private asking: Promise<void> | null = null;
  private busy = new Set<string>();
  /** Messages received per port (any kind, even ones we don't use), so the panel can show which port is alive. */
  hits = new Map<string, number>();
  lastPort = '';

  onEvent(fn: EventListener) {
    this.events.add(fn);
    return () => {
      this.events.delete(fn);
    };
  }

  /** Called when the status, device list or selection changes. */
  onChange(fn: ChangeListener) {
    this.changes.add(fn);
    return () => {
      this.changes.delete(fn);
    };
  }

  private emitChange() {
    this.changes.forEach((f) => f());
  }

  /** Ask the browser for MIDI access (shows a permission prompt the first time). */
  enable(): Promise<void> {
    if (!midiSupported()) {
      this.status = 'unsupported';
      this.emitChange();
      return Promise.resolve();
    }
    if (this.access) {
      this.refresh();
      return Promise.resolve();
    }
    if (this.asking) return this.asking;
    this.status = 'asking';
    this.emitChange();
    this.asking = navigator
      .requestMIDIAccess({ sysex: false })
      .then((access) => {
        this.access = access;
        access.onstatechange = () => this.refresh();
        this.status = 'ready';
        this.refresh();
      })
      .catch((err) => {
        console.warn('MIDI access refused', err);
        this.status = 'denied';
        this.emitChange();
      })
      .finally(() => {
        this.asking = null;
      });
    return this.asking;
  }

  disable() {
    this.detachAll();
    if (this.access) this.access.onstatechange = null;
    this.access = null;
    this.devices = [];
    this.status = midiSupported() ? 'off' : 'unsupported';
    this.emitChange();
  }

  select(id: string) {
    this.selected = id || 'all';
    this.refresh();
  }

  /** Try busy ports again (after closing the other program). */
  retry() {
    this.detachAll();
    this.busy.clear();
    this.refresh();
  }

  /** Keyboards plugged in right now that we're listening to. */
  listening(): MidiDevice[] {
    return this.devices.filter((d) => this.attached.has(d.id));
  }

  private detachAll() {
    this.attached.forEach((input) => {
      input.onmidimessage = null;
    });
    this.attached.clear();
  }

  /** Re-scan the inputs (also runs on every plug / unplug). */
  private refresh() {
    if (!this.access) return;
    const inputs: MIDIInput[] = [];
    this.access.inputs.forEach((input) => {
      if (input.state !== 'disconnected') inputs.push(input);
    });
    this.devices = inputs.map((i) => ({
      id: i.id,
      name: (i.name || 'MIDI keyboard').trim(),
      busy: this.busy.has(i.id),
    }));
    const want = new Set(inputs.filter((i) => this.selected === 'all' || i.id === this.selected).map((i) => i.id));
    // A picked keyboard that is unplugged: fall back to listening to everything.
    if (this.selected !== 'all' && !want.size) inputs.forEach((i) => want.add(i.id));
    this.attached.forEach((input, id) => {
      if (!want.has(id)) {
        input.onmidimessage = null;
        this.attached.delete(id);
      }
    });
    for (const input of inputs) {
      if (!want.has(input.id) || this.attached.has(input.id)) continue;
      const id = input.id;
      input.onmidimessage = (e: MIDIMessageEvent) => {
        if (!e.data) return;
        // Ignore clock / active sensing in the counter, they'd look like playing.
        if (e.data[0] < 0xf8) {
          this.hits.set(id, (this.hits.get(id) ?? 0) + 1);
          this.lastPort = id;
        }
        const ev = parseMidiMessage(e.data);
        if (ev) this.events.forEach((f) => f(ev, id));
      };
      this.attached.set(id, input);
      // Open it on purpose so we find out if another program is holding it (Windows lets only one app use a port).
      if (typeof input.open !== 'function') continue;
      input
        .open()
        .then(() => {
          if (this.busy.delete(id)) this.refresh();
        })
        .catch((err) => {
          console.warn('MIDI port busy', input.name, err);
          if (!this.busy.has(id)) {
            this.busy.add(id);
            this.refresh();
          }
        });
    }
    this.emitChange();
  }
}

export const midiInput = new MidiInputManager();
