import type { BootstrapPayload, PageId, ThemeMode } from "../types";
import { pageMeta } from "../lib/pages";
import { Icon } from "./Icon";
import { ThemeSwitch } from "./ThemePicker";
import { openUserGuide } from "../api";

interface TopbarProps {
  page: PageId;
  data: BootstrapPayload;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
}

export function Topbar({ page, data, themeMode, onThemeChange }: TopbarProps) {
  const meta = pageMeta(page);
  const title = page === "settings" ? "设置" : meta?.title ?? "概览";
  const milestone = page === "settings" ? "PREF" : meta?.milestone ?? "M0";

  return (
    <header className="topbar">
      <div className="topbar-breadcrumb">
        <span className="topbar-root">AURALIS</span>
        <span className="topbar-slash">/</span>
        <span className="topbar-current">{title}</span>
        <span className="topbar-milestone">{milestone}</span>
      </div>
      <div className="topbar-right">
        <span className="os-chip" title={data.os.label}>
          <Icon name="monitor" size={14} />
          <span className="os-chip-label">{data.os.label}</span>
        </span>
        {data.runtime === "desktop" ? (
          <button
            type="button"
            className="icon-button topbar-guide"
            aria-label="打开新手使用指南"
            title="打开新手使用指南"
            onClick={() => void openUserGuide().catch(() => undefined)}
          >
            <Icon name="info" size={14} />
          </button>
        ) : null}
        <ThemeSwitch mode={themeMode} onChange={onThemeChange} />
        <span className="topbar-version">v{data.appVersion}</span>
      </div>
    </header>
  );
}
