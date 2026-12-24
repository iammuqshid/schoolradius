import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { applyTheme, onSystemThemeChange, palettes, saveTheme, storedTheme, systemTheme, type Palette, type ThemeName } from './theme';

interface ThemeState {
  theme: ThemeName;
  palette: Palette;
  /** Switch and remember the choice in this browser. */
  setTheme: (t: ThemeName) => void;
}

const Ctx = createContext<ThemeState>({ theme: 'light', palette: palettes.light, setTheme: () => {} });

/** Light or dark: the person's saved choice, otherwise the device setting (followed live). */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(() => storedTheme() ?? systemTheme());
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => onSystemThemeChange(setThemeState), []);
  const value = useMemo(
    () => ({
      theme,
      palette: palettes[theme],
      setTheme: (t: ThemeName) => {
        saveTheme(t);
        setThemeState(t);
      },
    }),
    [theme],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
export const usePalette = () => useContext(Ctx).palette;
