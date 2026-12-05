import { useStore } from '../state/store';
import { SECTIONS } from '../sections';
import { APP_NAME } from '../config';
import { keyLabel } from '../music/theory';
import { Icon } from '../components/Icons';

export function Home() {
  const { setSection, root, scaleId, bpm, roulette } = useStore();
  const tools = SECTIONS.filter((s) => !['home', 'settings'].includes(s.id));
  const notes = roulette.layers.main.notes.length;
  return (
    <div className="page home">
      <div className="hero">
        <div className="hero-text">
          <h1>
            {APP_NAME}
          </h1>
          <p>
            A lab for dark melodies, heavy 808s and cinematic ideas. Generate, tweak, and drag the MIDI into Studio One.
          </p>
          <div className="btn-row">
            <button className="btn primary lg" onClick={() => setSection('roulette')}>
              <Icon.dice /> Spin a melody
            </button>
          </div>
        </div>
        <div className="hero-viz" aria-hidden>
          {Array.from({ length: 48 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${(i % 12) * -0.13}s`, height: `${20 + ((i * 37) % 70)}%` }} />
          ))}
        </div>
      </div>

      <div className="session-strip">
        <div>
          <small>Session key</small>
          <strong>{keyLabel(root, scaleId)}</strong>
        </div>
        <div>
          <small>Tempo</small>
          <strong>{bpm} BPM</strong>
        </div>
        <div>
          <small>Current melody</small>
          <strong>{notes ? `${notes} notes` : 'None yet'}</strong>
        </div>
      </div>

      <div className="tool-grid">
        {tools.map((t) => (
          <button key={t.id} className={`tool-card ${t.step > 1 ? 'soon' : ''}`} onClick={() => setSection(t.id)}>
            <span className="tool-icon">
              <t.icon />
            </span>
            <span className="tool-name">{t.name}</span>
            <span className="tool-blurb">{t.blurb}</span>
            <span className={`tool-status ${t.step === 1 ? 'ready' : ''}`}>{t.step === 1 ? 'Ready' : `Coming in step ${t.step}`}</span>
          </button>
        ))}
      </div>

      <div className="tips">
        <h3>Shortcuts</h3>
        <ul>
          <li><kbd>Space</kbd> play / stop</li>
          <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> redo</li>
          <li>Piano roll: <kbd>Delete</kbd> removes selected notes, <kbd>↑</kbd>/<kbd>↓</kbd> transpose (<kbd>Shift</kbd> = octave), <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate, <kbd>Ctrl</kbd>+<kbd>A</kbd> select all</li>
        </ul>
      </div>
    </div>
  );
}
