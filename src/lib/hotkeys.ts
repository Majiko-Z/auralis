export const PAD_KEYS = ["1", "2", "3", "4", "Q", "W", "E", "R", "A", "S", "D", "F", "Z", "X", "C", "V"];

export const GLOBAL_SHORTCUTS = PAD_KEYS.map(
  (key) => `CommandOrControl+Alt+${key}`,
);

export const GLOBAL_SHORTCUT_LABELS = PAD_KEYS.map((key) => `Ctrl+Alt+${key}`);

export const GLOBAL_HOTKEY_TOTAL = GLOBAL_SHORTCUTS.length;

export const DEFAULT_GLOBAL_SHORTCUTS = GLOBAL_SHORTCUTS;

export function shortcutLabel(shortcut: string): string {
  return shortcut
    .split("+")
    .map((part) => (part === "CommandOrControl" ? "Ctrl" : part))
    .join("+");
}
