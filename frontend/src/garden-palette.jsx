import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Name, background, flower, stem and leaf, petal line, and lettering from Type Garden.
const palettes = [
  ['rose-noir', 'Rose noir', '#000000', '#FF1400', '#3257FF', '#FFB4A8', '#FFFFFF'],
  ['paper', 'Paper', '#F3EEE4', '#FF3B1F', '#1C2B8F', '#FFD2C4', '#111111', 'light'],
  ['midnight', 'Midnight', '#0D1B4C', '#FF5A4E', '#9FB4FF', '#FFD6CF', '#FFFFFF'],
  ['citrus', 'Citrus', '#0E1A12', '#FF8A00', '#1FA463', '#FFE2B8', '#FFF6E8'],
  ['orchid', 'Orchid', '#140A1F', '#E63CFF', '#2FB8A6', '#F9D1FF', '#FFFFFF'],
  ['moss', 'Moss', '#133A2A', '#FFB7C5', '#7FD18B', '#FFFFFF', '#F6F1E7'],
  ['tomato', 'Tomato', '#FF1400', '#FFF1E0', '#0B0B0B', '#FF1400', '#000000', 'light'],
  ['butter', 'Butter', '#FFE9A8', '#E4002B', '#0F5132', '#FFC2C2', '#1A1A1A', 'light'],
  ['blush', 'Blush', '#FAD4D8', '#C8102E', '#274690', '#FFE3E6', '#1A1A1A', 'light'],
  ['mono', 'Mono', '#000000', '#F2F2F2', '#6E6E6E', '#000000', '#FFFFFF'],
].map(([id, name, background, flower, stem, outline, ink, tone = 'dark']) => ({ id, name, background, flower, stem, outline, ink, tone }));
const defaultPalette = palettes.find(palette => palette.id === 'paper');
const previousPalettes = { poppy: 'rose-noir', fern: 'moss', iris: 'orchid', amber: 'citrus', rosewater: 'blush', moon: 'mono' };
const storageKey = 'dash.gardenPalette';
const PaletteContext = createContext(null);

export function GardenPaletteProvider({ children }) {
  const [palette, setPalette] = useState(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      const id = previousPalettes[stored] || stored;
      return palettes.find(item => item.id === id) || defaultPalette;
    } catch {
      return defaultPalette;
    }
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.gardenPalette = palette.id;
    root.dataset.gardenTone = palette.tone;
    root.style.setProperty('--garden-background', palette.background);
    root.style.setProperty('--garden-bloom', palette.flower);
    root.style.setProperty('--garden-vine', palette.stem);
    root.style.setProperty('--garden-bloom-edge', palette.outline);
    root.style.setProperty('--garden-text', palette.ink);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.background);
    try {
      window.localStorage.setItem(storageKey, palette.id);
    } catch {
      // The current tab can still switch palettes if storage is blocked.
    }
  }, [palette]);

  return <PaletteContext.Provider value={{ palette, setPalette }}>{children}</PaletteContext.Provider>;
}

export function GardenPalette({ compact = false }) {
  const { palette, setPalette } = useContext(PaletteContext);
  const menu = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!compact) return;
    function dismissOutside(event) {
      const disclosure = menu.current;
      if (disclosure?.open && !disclosure.contains(event.target)) disclosure.open = false;
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [compact]);

  function closeMenu() {
    if (!menu.current?.open) return;
    menu.current.open = false;
    trigger.current.focus();
  }

  const choices = <div className="garden-palette" role="group" aria-label="Garden palette">
    {palettes.map(option => <button key={option.id} className="garden-palette-swatch" type="button"
      data-garden-palette={option.id} aria-label={option.name} title={option.name}
      style={{ '--swatch-bg': option.background, '--swatch-flower': option.flower, '--swatch-stem': option.stem }}
      aria-pressed={option.id === palette.id} onClick={() => { setPalette(option); closeMenu(); }} />)}
  </div>;

  if (!compact) return choices;
  return <details className="garden-palette-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape' && menu.current.open) { event.stopPropagation(); closeMenu(); }
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }}>
    <summary className="garden-palette-trigger" ref={trigger} aria-label={`Garden palette: ${palette.name}`} title="Garden palette">
      <span className="garden-palette-swatch" aria-hidden="true" />
    </summary>
    {choices}
  </details>;
}
