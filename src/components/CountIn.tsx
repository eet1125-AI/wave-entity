import { useEffect, useState } from 'react';
import { engine } from '../audio/engine';
import { useStore } from '../state/store';

/** On/off button for the count-in, next to every Record button. */
export function CountInToggle({ disabled = false }: { disabled?: boolean }) {
  const on = useStore((s) => s.settings.countIn);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <button
      className={`btn sm count-btn ${on ? 'on' : ''}`}
      onClick={() => setSettings({ countIn: !on })}
      disabled={disabled}
      aria-pressed={on}
      title={on ? 'Count-in is on: Record goes back to the start, clicks one bar (1, 2, 3, 4), then records' : 'Count-in is off: Record starts right away'}
    >
      1·2·3·4 count-in {on ? 'on' : 'off'}
    </button>
  );
}

/** Big 1, 2, 3, 4 over the page while the count-in clicks. Taps go through it to the pads. */
export function CountInOverlay() {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const b = engine.countBeat();
      setBeat(b);
      raf = engine.counting || b > 0 ? requestAnimationFrame(tick) : 0;
    };
    const off = engine.subscribe(() => {
      if (!raf) raf = requestAnimationFrame(tick);
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);
  if (!beat) return null;
  return (
    <div className="count-in" role="status">
      <span key={beat}>{beat}</span>
    </div>
  );
}
