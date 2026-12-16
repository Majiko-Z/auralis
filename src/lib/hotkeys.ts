import { t } from "./i18n";
export const PAD_KEYS = ["1", "2", "3", "4", "Q", "W", "E", "R", "A", "S", "D", "F", "Z", "X", "C", "V"];

export const GLOBAL_SHORTCUTS = PAD_KEYS.map(
  (key) => `CommandOrControl+Alt+${key}`,
);

export const GLOBAL_SHORTCUT_LABELS = PAD_KEYS.map((key) => `Ctrl+Alt+${key}`);

export const TRANSPORT_SHORTCUTS = [
  "CommandOrControl+Alt+F5",
  "CommandOrControl+Alt+F6",
  "CommandOrControl+Alt+F7",
  "CommandOrControl+Alt+F8",
];

export const TRANSPORT_ACTION_LABELS = [t("播放/暂停队列"), t("下一首"), t("上一首"), t("停止队列")];

export const GLOBAL_HOTKEY_TOTAL = GLOBAL_SHORTCUTS.length + TRANSPORT_SHORTCUTS.length;

export const DEFAULT_GLOBAL_SHORTCUTS = GLOBAL_SHORTCUTS;
export const DEFAULT_TRANSPORT_SHORTCUTS = TRANSPORT_SHORTCUTS;

export function shortcutLabel(shortcut: string): string {
  return shortcut
    .split("+")
    .map((part) => (part === "CommandOrControl" ? "Ctrl" : part))
    .join("+");
}
