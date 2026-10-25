import type { BootstrapPayload, PageId, ThemeName } from "../types";
import { NAV_ITEMS } from "../lib/pages";
import { Icon } from "./Icon";
import { shortId } from "../lib/format";

interface SidebarProps {
  page: PageId;
  theme: ThemeName;
  data: BootstrapPayload;
  onNavigate: (page: PageId) => void;
}

export function Sidebar({ page, theme, data, onNavigate }: SidebarProps) {
  const items = NAV_ITEMS.filter((item) => item.id !== "overview");
  const activeMeta = NAV_ITEMS.find((item) => item.id === page);

  return (
    <aside className="sidebar">
      <button type="button" className="brand" onClick={() => onNavigate("overview")} aria-label="返回概览">
        <img
          className="brand-mark"
          src={theme === "light" ? "/auralis-mark-inverse.svg" : "/auralis-mark.svg"}
          alt=""
          width={40}
          height={40}
        />
        <span className="brand-copy">
          <span className="brand-zh">聆境</span>
          <span className="brand-en">AURALIS</span>
        </span>
      </button>

      <div className="sidebar-section">
        <span className="sidebar-label">WORKSPACE</span>
        <nav className="nav" aria-label="主要导航">
          <button
            type="button"
            className={`nav-item ${page === "overview" ? "is-active" : ""}`}
            onClick={() => onNavigate("overview")}
            aria-current={page === "overview" ? "page" : undefined}
          >
            <Icon name="overview" size={17} />
            <span>概览</span>
            <span className="nav-badge">M0</span>
          </button>
          {items.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`nav-item ${page === item.id ? "is-active" : ""}`}
              onClick={() => onNavigate(item.id)}
              aria-current={page === item.id ? "page" : undefined}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.shortTitle}</span>
              <span className={`nav-badge ${item.milestone === "M3" ? "is-later" : ""}`}>
                {item.milestone}
              </span>
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-divider" />

      <div className="sidebar-section">
        <span className="sidebar-label">PREFERENCES</span>
        <button
          type="button"
          className={`nav-item ${page === "settings" ? "is-active" : ""}`}
          onClick={() => onNavigate("settings")}
          aria-current={page === "settings" ? "page" : undefined}
        >
          <Icon name="settings" size={17} />
          <span>设置</span>
        </button>
      </div>

      <div className="sidebar-spacer" />

      <div className="sidebar-status">
        <div className="sidebar-status-head">
          <Icon name="shield" size={14} />
          <span>LOCAL FIRST</span>
        </div>
        <p>所有素材与设置只保存在本机。</p>
        <div className="sidebar-status-meta">
          <span>ID</span>
          <code title={data.installMeta.installId}>
            {data.runtime === "browser" ? "PREVIEW" : shortId(data.installMeta.installId, 10)}
          </code>
        </div>
      </div>

      <div className="sidebar-foot">
        <span className="sidebar-foot-version">v{data.appVersion}</span>
        <span className="sidebar-foot-mode">
          {activeMeta?.milestone ?? "M0"} · {data.buildProfile}
        </span>
      </div>
    </aside>
  );
}
