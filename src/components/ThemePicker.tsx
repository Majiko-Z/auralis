import { t } from "../lib/i18n";
import type { ThemeMode, ThemeName } from "../types";
import { THEME_LABELS, THEME_MODES } from "../lib/theme";
import { Icon } from "./Icon";

interface ThemePickerProps {
  mode: ThemeMode;
  resolved: ThemeName;
  onChange: (mode: ThemeMode) => void;
}

const icons: Record<ThemeMode, "monitor" | "sun" | "moon"> = {
  system: "monitor",
  light: "sun",
  dark: "moon",
};

export function ThemePicker({ mode, resolved, onChange }: ThemePickerProps) {
  return (
    <div className="theme-picker" role="radiogroup" aria-label={t("界面主题")}>
      {THEME_MODES.map((item) => {
        const active = mode === item;
        const previewTheme: ThemeName = item === "system" ? resolved : item;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={active}
            className={`theme-choice ${active ? "is-active" : ""}`}
            key={item}
            onClick={() => onChange(item)}
          >
            <span className={`theme-preview preview-${previewTheme}`} aria-hidden="true">
              <span className="preview-sidebar" />
              <span className="preview-main">
                <span className="preview-line preview-line-lg" />
                <span className="preview-line" />
                <span className="preview-block-row">
                  <span />
                  <span />
                  <span />
                </span>
              </span>
            </span>
            <span className="theme-choice-copy">
              <span className="theme-choice-title">
                <Icon name={icons[item]} size={14} />
                {THEME_LABELS[item].title}
              </span>
              <span className="theme-choice-desc">{THEME_LABELS[item].description}</span>
            </span>
            <span className="theme-choice-mark" aria-hidden="true">
              {active ? <Icon name="check" size={14} /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ThemeSwitch({ mode, onChange }: Omit<ThemePickerProps, "resolved">) {
  return (
    <div className="theme-switch" role="group" aria-label={t("主题快速切换")}>
      {THEME_MODES.map((item) => (
        <button
          key={item}
          type="button"
          className={mode === item ? "is-active" : ""}
          aria-pressed={mode === item}
          title={THEME_LABELS[item].title}
          onClick={() => onChange(item)}
        >
          <Icon name={icons[item]} size={15} />
          <span className="sr-only">{THEME_LABELS[item].title}</span>
        </button>
      ))}
    </div>
  );
}
