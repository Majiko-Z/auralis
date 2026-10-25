import type { ThemeMode, ThemeName } from "../types";

export const THEME_STORAGE_KEY = "auralis.theme";
export const THEME_MODES: ThemeMode[] = ["system", "light", "dark"];

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

export function resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): ThemeName {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  return systemPrefersDark ? "dark" : "light";
}

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function readStoredTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

export function writeStoredTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // A locked-down WebView can reject localStorage; the current session still
    // applies the theme, and the backend remains the source of truth on desktop.
  }
}

export function applyDocumentTheme(theme: ThemeName, mode: ThemeMode): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themeSource = mode;
  root.style.colorScheme = theme;
}

export function cycleThemeMode(mode: ThemeMode): ThemeMode {
  if (mode === "system") return "light";
  if (mode === "light") return "dark";
  return "system";
}

export const THEME_LABELS: Record<ThemeMode, { title: string; description: string }> = {
  system: { title: "跟随系统", description: "根据 Windows 外观自动切换" },
  light: { title: "白底黑字", description: "纸张式浅色界面" },
  dark: { title: "黑底白字", description: "低光环境深色界面" },
};
