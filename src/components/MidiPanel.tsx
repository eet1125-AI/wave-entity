import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore, type MidiInSettings } from '../state/store';
import { midiInput, type MidiInStatus } from '../audio/midiInput';
import { isRecArmed, liveActivity, liveTargetLabel, setRecArmed, subscribeLive } from '../audio/liveRouter';
import { engine } from '../audio/engine';
import { CountInToggle } from './CountIn';
import { useRunning } from './TransportBar';
import type { VelocityCurve } from '../music/midiIn';

/** Re-render when MIDI devices or status change. */
function useMidiStatus() {
  const [, bump] = useState(0);
  useEffect(() => midiInput.onChange(() => bump((n) => n + 1)), []);
  useEffect(() => subscribeLive(() => bump((n) => n + 1)), []);
  // Re-draw when a port receives its first message (shows which port is alive).
  useEffect(() => {
    let seen = 0;
    const t = window.setInterval(() => {
      const n = [...midiInput.hits.values()].filter(Boolean).length;
      if (n !== seen) {
        seen = n;
        bump((x) => x + 1);
      }
    }, 300);
    return () => window.clearInterval(t);
  }, []);
  return {
    status: midiInput.status,
    devices: midiInput.devices,
    listening: midiInput.listening(),
  };
}

export function useRecArmed() {
  return useSyncExternalStore(subscribeLive, isRecArmed);
}

/** Lights up for a moment on every note (runs on its own clock, no React re-renders). */
function useActivityLight(ref: React.RefObject<HTMLElement | null>, textRef?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = () => {
      if (liveActivity.at !== last) {
        last = liveActivity.at;
        const el = ref.current;
        if (el) {
          el.classList.remove('hit');
          void el.offsetWidth;
          el.classList.add('hit');
        }
        if (textRef?.current) textRef.current.textContent = liveActivity.text;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ref, textRef]);
}

function statusText(status: MidiInStatus, count: number): string {
  switch (status) {
    case 'unsupported':
      return 'This browser can’t use MIDI keyboards';
    case 'off':
      return 'Not connected';
    case 'asking':
      return 'Waiting for permission…';
    case 'denied':
      return 'Permission blocked';
    default:
      return count ? `Connected (${count} MIDI port${count > 1 ? 's' : ''})` : 'No keyboard found: plug it in';
  }
}

const VELOCITY: { value: VelocityCurve; label: string; hint: string }[] = [
  {
    value: 'played',
    label: 'As played',
    hint: 'How hard you hit is how loud it plays',
  },
  {
    value: 'soft',
    label: 'Light touch',
    hint: 'Soft playing comes out louder (good for stiff or small keyboards)',
  },
  {
    value: 'hard',
    label: 'Heavy touch',
    hint: 'You have to hit harder to get loud notes',
  },
  {
    value: 'fixed',
    label: 'Fixed',
    hint: 'Every note the same loudness (Settings → Velocity for drawn notes)',
  },
];
const SNAP = [
  { value: 0, label: 'Off' },
  { value: 0.25, label: '1/16' },
  { value: 0.5, label: '1/8' },
  { value: 1, label: '1/4' },
];

/** Everything about the MIDI keyboard: connect, pick it, how it plays. Used in the top-bar popover and in Settings. */
export function MidiPanel() {
  const { status, devices, listening } = useMidiStatus();
  const m = useStore((s) => s.settings.midiIn);
  const setSettings = useStore((s) => s.setSettings);
  const target = useStore(useShallow((s) => liveTargetLabel(s)));
  const set = (p: Partial<MidiInSettings>) => setSettings({ midiIn: { ...useStore.getState().settings.midiIn, ...p } });
  const lightRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  useActivityLight(lightRef, textRef);

  const connect = async () => {
    await engine.start();
    set({ enabled: true });
    await midiInput.enable();
  };

  if (status === 'unsupported') {
    return (
      <div className="midi-panel">
        <p className="midi-warn">This browser can’t use MIDI keyboards.</p>
        <p className="fine">
          Open the app in Chrome or Edge (Android tablet, Windows or Mac). Safari on iPhone and iPad doesn’t support MIDI keyboards in web apps. The page also has to be the
          https:// address.
        </p>
      </div>
    );
  }

  const on = status === 'ready' || status === 'asking';
  return (
    <div className="midi-panel">
      <div className="midi-status">
        <span ref={lightRef} className={`midi-led ${status === 'ready' && listening.length ? 'on' : ''}`} />
        <strong>{statusText(status, listening.length)}</strong>
        {on ? (
          <button className="btn ghost sm" onClick={() => set({ enabled: false })}>
            Turn off
          </button>
        ) : (
          <button className="btn primary sm" onClick={connect}>
            Connect keyboard
          </button>
        )}
      </div>

      {status === 'denied' && (
        <p className="fine">
          The browser said no. Tap the icon left of the address bar → <b>Site settings</b> → <b>MIDI devices</b> → Allow, then press Connect again.
        </p>
      )}
      {status === 'off' && (
        <p className="fine">Plug your keyboard in (USB-C works on Android tablets), press Connect, and say Allow when the browser asks. The app remembers it next time.</p>
      )}

      {status === 'ready' && (
        <>
          {devices.length > 0 ? (
            <>
              <div className="midi-devices" role="radiogroup" aria-label="Keyboard">
                <button role="radio" aria-checked={m.device === 'all'} className={`ip-chip ${m.device === 'all' ? 'on' : ''}`} onClick={() => set({ device: 'all' })}>
                  All keyboards
                </button>
                {devices.map((d) => (
                  <button
                    key={d.id}
                    role="radio"
                    aria-checked={m.device === d.id}
                    className={`ip-chip midi-port ${m.device === d.id ? 'on' : ''} ${d.busy ? 'busy' : ''} ${midiInput.hits.get(d.id) ? 'alive' : ''}`}
                    onClick={() => set({ device: d.id })}
                    title={d.busy ? 'Another program is using this port' : midiInput.hits.get(d.id) ? 'Notes are coming in on this port' : 'Nothing received on this port yet'}
                  >
                    <i className="port-dot" />
                    {d.name}
                    {d.busy && <small> (busy)</small>}
                  </button>
                ))}
              </div>
              {devices.some((d) => d.busy) && (
                <div className="midi-warn">
                  A port is busy: another program has it. On Windows only one program can use a MIDI port at a time. Close Studio One, Arturia MIDI Control Center / Analog Lab (or
                  turn the keyboard off in their MIDI settings), then{' '}
                  <button className="btn sm" onClick={() => midiInput.retry()}>
                    Try again
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="fine">Nothing plugged in yet. It shows up here as soon as you connect it, no reload needed.</p>
          )}

          <div className="midi-now">
            <div>
              <span className="ctl-label">Your keys play</span>
              <strong>{target.keys}</strong>
              <small>Drums: {target.drums}</small>
            </div>
            <span className="midi-last" ref={textRef}>
              Play a key…
            </span>
          </div>
          {liveActivity.needsTap && <p className="midi-warn">Tap anywhere on the screen once to turn the sound on.</p>}
        </>
      )}

      <div className="midi-opts">
        <div className="midi-row">
          <span className="ctl-label">Touch</span>
          <div className="seg">
            {VELOCITY.map((v) => (
              <button key={v.value} className={m.velocity === v.value ? 'on' : ''} onClick={() => set({ velocity: v.value })} title={v.hint}>
                {v.label}
              </button>
            ))}
          </div>
        </div>
        <div className="midi-row">
          <span className="ctl-label">Octave</span>
          <div className="midi-oct">
            <button className="btn ghost sm" onClick={() => set({ octave: Math.max(-3, m.octave - 1) })} aria-label="Octave down">
              −
            </button>
            <span>{m.octave > 0 ? `+${m.octave}` : m.octave}</span>
            <button className="btn ghost sm" onClick={() => set({ octave: Math.min(3, m.octave + 1) })} aria-label="Octave up">
              +
            </button>
          </div>
        </div>
        <div className="midi-row">
          <span className="ctl-label">Drum pads</span>
          <div className="seg">
            <button
              className={m.drumMap === 'gm' ? 'on' : ''}
              onClick={() => set({ drumMap: 'gm' })}
              title="Standard drum notes: C1 kick, D1 snare, D#1 clap, F#1 hat, A#1 open hat, C#2 crash (same as the MIDI export)"
            >
              Standard (GM)
            </button>
            <button
              className={m.drumMap === 'pads' ? 'on' : ''}
              onClick={() => set({ drumMap: 'pads' })}
              title="Eight pads in a row from C1 up: kick, snare, clap, rim, hat, open hat, perc, crash"
            >
              Pads in a row
            </button>
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={m.ch10Drums} onChange={(e) => set({ ch10Drums: e.target.checked })} />
          Drum pads (MIDI channel 10) play drums on every page
        </label>
        <div className="midi-row">
          <span className="ctl-label">Record snap</span>
          <div className="seg">
            {SNAP.map((q) => (
              <button key={q.value} className={m.quantize === q.value ? 'on' : ''} onClick={() => set({ quantize: q.value })}>
                {q.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Top-bar MIDI button: lights when a keyboard is connected and blinks on every note. */
export function MidiButton() {
  const { status, listening } = useMidiStatus();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const ledRef = useRef<HTMLButtonElement>(null);
  useActivityLight(ledRef);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const connected = status === 'ready' && listening.length > 0;
  const title = connected ? `MIDI keyboard: ${listening.map((d) => d.name).join(', ')}` : `MIDI keyboard: ${statusText(status, 0)}`;
  return (
    <div className="skin-menu midi-menu" ref={ref}>
      <button
        ref={ledRef}
        className={`t-btn sm midi-btn ${connected ? 'live' : ''} ${status === 'ready' && !connected ? 'wait' : ''} ${liveActivity.needsTap ? 'tap' : ''} ${open ? 'open' : ''}`}
        onClick={() => setOpen(!open)}
        title={title}
        aria-label={title}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <rect x="2.5" y="6" width="19" height="12" rx="2" />
          <path d="M7.5 13v5M12 13v5M16.5 13v5" />
          <path d="M6.2 6h2.6v7H6.2zM10.7 6h2.6v7h-2.6zM15.2 6h2.6v7h-2.6z" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {open && (
        <div className="skin-pop midi-pop">
          <h3>MIDI keyboard</h3>
          <MidiPanel />
        </div>
      )}
    </div>
  );
}

/** True once a MIDI keyboard connection is on. */
export function useMidiReady() {
  return useSyncExternalStore(
    (f) => midiInput.onChange(f),
    () => midiInput.status === 'ready',
  );
}

/** Record button for tools that take notes from the keyboard (Melody, 808). */
export function MidiRecButton({ what }: { what: string }) {
  const armed = useRecArmed();
  const running = useRunning();
  if (!useMidiReady()) return null;
  return (
    <>
    <button
      className={`btn sm rec-btn ${armed ? 'on' : ''}`}
      onClick={() => setRecArmed(!armed)}
      aria-pressed={armed}
      title={`Record from your MIDI keyboard: while the loop plays, what you play is added to ${what} (snap is in the MIDI menu). Undo takes it back.`}
    >
      <span className="rec-dot" /> {armed ? 'Recording keys' : 'Rec keys'}
    </button>
    <CountInToggle disabled={armed && running} />
    </>
  );
}
