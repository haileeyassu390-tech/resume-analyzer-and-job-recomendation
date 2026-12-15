import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext(null);
const THEME_STORAGE_KEY = "hajobema_theme";
const THEME_MODES = ["light", "dark"];

function readSavedTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return THEME_MODES.includes(saved) ? saved : "light";
  } catch {
    return "light";
  }
}

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(readSavedTheme);
  const resolvedTheme = mode;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // The theme still works for this session when storage is unavailable.
    }
  }, [mode, resolvedTheme]);

  const value = useMemo(() => ({ mode, setMode, resolvedTheme }), [mode, resolvedTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
