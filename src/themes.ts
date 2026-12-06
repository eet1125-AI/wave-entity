/** App skins. The look itself is CSS: `html[data-theme='…']` blocks at the end of index.css. */
export type ThemeId = 'neon' | 'frost' | 'hardware' | 'ember' | 'phosphor' | 'street';

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  blurb: string;
  /** Browser / title-bar color. */
  bar: string;
  /** Three swatch colors for the picker: background, main accent, second accent. */
  swatch: [string, string, string];
}

export const THEMES: ThemeInfo[] = [
  { id: 'neon', name: 'Neon', blurb: 'Deep indigo with cyan and magenta glow (default)', bar: '#060920', swatch: ['#0b1036', '#19f0ff', '#ff2bd6'] },
  { id: 'frost', name: 'Frost', blurb: 'Light silver glass, cyan and pink, pastel pads', bar: '#2b3a55', swatch: ['#e9eef6', '#00b8d9', '#ff5fa2'] },
  { id: 'hardware', name: 'Hardware', blurb: 'Navy metal box, glowing amber pads, LCD display', bar: '#121a2a', swatch: ['#1a2436', '#ffab2e', '#2ad4c4'] },
  { id: 'ember', name: 'Ember', blurb: 'Dark with copper and orange glow, cyan touches', bar: '#140b07', swatch: ['#1c100b', '#ff8a3d', '#3fd8ff'] },
  { id: 'street', name: 'Street', blurb: "Eric's own: rusted metal and glass over a graffiti alley", bar: '#3a3631', swatch: ['#7d776d', '#efede8', '#1f2b44'] },
  { id: 'phosphor', name: 'Phosphor', blurb: 'Old green-screen monitor with scanlines', bar: '#020a05', swatch: ['#03140a', '#39ff88', '#c8ff4d'] },
];

export const themeInfo = (id: string): ThemeInfo => THEMES.find((t) => t.id === id) ?? THEMES[0];

/** Puts the skin on the page (and the phone / window title bar). */
export function applyTheme(id: string) {
  const t = themeInfo(id);
  document.documentElement.dataset.theme = t.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bar);
}
