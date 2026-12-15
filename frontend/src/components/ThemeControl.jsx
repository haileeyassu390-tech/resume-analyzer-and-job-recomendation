import React from "react";
import { useTheme } from "../ThemeContext";

function ThemeIcon({ mode }) {
  return mode === "light" ? (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.1 15.1A8.5 8.5 0 0 1 8.9 3.9 8.5 8.5 0 1 0 20.1 15.1Z" />
    </svg>
  );
}

export default function ThemeControl() {
  const { mode, setMode } = useTheme();

  return (
    <div className="theme-control" role="group" aria-label="Choose appearance">
      {["light", "dark"].map((theme) => (
        <button
          key={theme}
          className={`theme-option${mode === theme ? " active" : ""}`}
          type="button"
          onClick={() => setMode(theme)}
          aria-pressed={mode === theme}
          aria-label={`${theme === "light" ? "Light" : "Dark"} mode`}
        >
          <ThemeIcon mode={theme} />
          <span>{theme === "light" ? "Light" : "Dark"}</span>
        </button>
      ))}
    </div>
  );
}
