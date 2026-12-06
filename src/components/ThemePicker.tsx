import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { THEMES, themeInfo, type ThemeId } from '../themes';

function Swatch({ colors }: { colors: [string, string, string] }) {
  return (
    <span className="skin-swatch" style={{ background: colors[0] }} aria-hidden>
      <i style={{ background: colors[1], boxShadow: `0 0 6px ${colors[1]}` }} />
      <i style={{ background: colors[2], boxShadow: `0 0 6px ${colors[2]}` }} />
    </span>
  );
}

/** Skin cards, used in the top-bar popover and on the Settings page. */
export function ThemeGrid({ onPick }: { onPick?: (id: ThemeId) => void }) {
  const theme = useStore((s) => s.settings.theme);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <div className="skin-grid" role="radiogroup" aria-label="Skin">
      {THEMES.map((t) => (
        <button
          key={t.id}
          role="radio"
          aria-checked={theme === t.id}
          className={`skin-card ${theme === t.id ? 'on' : ''}`}
          onClick={() => {
            setSettings({ theme: t.id });
            onPick?.(t.id);
          }}
        >
          <Swatch colors={t.swatch} />
          <span className="skin-text">
            <strong>{t.name}</strong>
            <small>{t.blurb}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Top-bar button: shows the current skin, opens the picker. */
export function ThemeButton() {
  const theme = useStore((s) => s.settings.theme);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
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
  const info = themeInfo(theme);
  return (
    <div className="skin-menu" ref={ref}>
      <button className={`t-btn sm skin-btn ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} title={`Skin: ${info.name} (click to change the look)`} aria-expanded={open}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z" />
          <circle cx="7.5" cy="11" r="1.2" fill="currentColor" />
          <circle cx="10.5" cy="7.2" r="1.2" fill="currentColor" />
          <circle cx="15" cy="7.5" r="1.2" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="skin-pop">
          <h3>Skin</h3>
          <ThemeGrid />
        </div>
      )}
    </div>
  );
}
