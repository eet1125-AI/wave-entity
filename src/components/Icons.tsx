// Small inline icon set (stroke icons, inherit currentColor).
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  home: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></svg>
  ),
  dice: () => (
    <svg viewBox="0 0 24 24" {...P}><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" /><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" /><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" /><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" /></svg>
  ),
  wave: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0" /></svg>
  ),
  dna: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M7 3c0 6 10 6 10 12s-10 3-10 6" /><path d="M17 3c0 6-10 6-10 12" /><path d="M9 7h6M9 17h6" /></svg>
  ),
  bass: () => (
    <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></svg>
  ),
  chords: () => (
    <svg viewBox="0 0 24 24" {...P}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M8 4v10M12 4v10M16 4v10" /><path d="M8 14v6M12 14v6M16 14v6" /></svg>
  ),
  drums: () => (
    <svg viewBox="0 0 24 24" {...P}><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /><circle cx="17" cy="17" r="1.3" fill="currentColor" /></svg>
  ),
  folder: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M3 6h6l2 2h10v11H3z" /></svg>
  ),
  gear: () => (
    <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>
  ),
  play: () => (
    <svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor" /></svg>
  ),
  stop: () => (
    <svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" /></svg>
  ),
  metro: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M9 3h6l4 18H5z" /><path d="M12 15l5-8" /></svg>
  ),
  download: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M4 21h16" /></svg>
  ),
  undo: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 010 10h-3" /></svg>
  ),
  redo: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M15 14l5-5-5-5" /><path d="M20 9H9a5 5 0 000 10h3" /></svg>
  ),
  spark: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" /></svg>
  ),
  send: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M4 12h14" /><path d="M13 6l6 6-6 6" /></svg>
  ),
  volume: () => (
    <svg viewBox="0 0 24 24" {...P}><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16.5 8.5a5 5 0 010 7" /></svg>
  ),
};
