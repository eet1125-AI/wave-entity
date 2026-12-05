import { useStore } from '../state/store';
import { SECTIONS } from '../sections';
import { APP_NAME, APP_TAGLINE } from '../config';

export function Sidebar() {
  const section = useStore((s) => s.section);
  const setSection = useStore((s) => s.setSection);
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="brand">
        <div className="brand-mark" aria-hidden>
          <svg viewBox="0 0 32 32">
            <defs>
              <linearGradient id="bm" x1="0" x2="1" y1="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" />
                <stop offset="1" stopColor="var(--accent-2)" />
              </linearGradient>
            </defs>
            <path d="M3 16c3-9 6-9 9 0s6 9 9 0 5-7 8-2" fill="none" stroke="url(#bm)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="brand-text">
          <strong>{APP_NAME}</strong>
          <span>{APP_TAGLINE}</span>
        </div>
      </div>
      <ul>
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <button className={`nav-item ${section === s.id ? 'active' : ''}`} onClick={() => setSection(s.id)} title={s.name}>
              <span className="nav-icon">
                <s.icon />
              </span>
              <span className="nav-label">{s.name}</span>
              {s.step > 1 && <span className="nav-badge">soon</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="sidebar-foot">
        <span>Runs in your browser. Nothing leaves your device.</span>
      </div>
    </nav>
  );
}
