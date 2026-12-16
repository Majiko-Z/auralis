import translations from "../locales/en.json";

export type Language = "zh-CN" | "en";

const STORAGE_KEY = "auralis.language";
let current: Language = "zh-CN";

try {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "en" || stored === "zh-CN") current = stored;
} catch {
  // The browser preview or a hardened WebView may reject localStorage.
}

if (typeof document !== "undefined") {
  document.documentElement.lang = current === "en" ? "en" : "zh-CN";
}

export function getLanguage(): Language {
  return current;
}

export function setLanguage(language: Language) {
  current = language;
  try {
    window.localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Non-fatal: the current session still switches language.
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  }
}

export function t(key: string, params: unknown[] = []): string {
  const translated =
    current === "en" && typeof translations === "object" && translations !== null
      ? (translations as Record<string, string>)[key] ?? key
      : key;
  if (params.length === 0) return translated;
  return translated.replace(/\{(\d+)\}/g, (_match, index: string) => {
    const value = params[Number(index)];
    return value === undefined || value === null ? "" : String(value);
  });
}
