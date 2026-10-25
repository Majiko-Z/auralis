import { useCallback, useEffect, useMemo, useState } from "react";
import type { ThemeMode, ThemeName } from "../types";
import { persistTheme } from "../api";
import {
  applyDocumentTheme,
  readStoredTheme,
  resolveTheme,
  systemPrefersDark,
  writeStoredTheme,
} from "../lib/theme";

export interface ThemeController {
  mode: ThemeMode;
  resolved: ThemeName;
  error: string | null;
  setMode: (mode: ThemeMode) => Promise<void>;
}

export function useTheme(initialMode?: ThemeMode): ThemeController {
  const [mode, setModeState] = useState<ThemeMode>(() => initialMode ?? readStoredTheme());
  const [prefersDark, setPrefersDark] = useState<boolean>(() => systemPrefersDark());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = (event: MediaQueryListEvent) => setPrefersDark(event.matches);
    setPrefersDark(media.matches);
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (!initialMode) return;
    setModeState(initialMode);
  }, [initialMode]);

  const resolved = useMemo(() => resolveTheme(mode, prefersDark), [mode, prefersDark]);

  useEffect(() => {
    applyDocumentTheme(resolved, mode);
    writeStoredTheme(mode);
  }, [mode, resolved]);

  const setMode = useCallback(async (next: ThemeMode) => {
    setModeState(next);
    setError(null);
    try {
      await persistTheme(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, []);

  return { mode, resolved, error, setMode };
}
