import { useState } from "react";
import type { BootstrapPayload, ThemeMode, ThemeName } from "../types";
import { ThemePicker } from "../components/ThemePicker";
import { CapabilityNotice } from "../components/CapabilityNotice";
import { Icon } from "../components/Icon";
import { formatBuild, formatUnixDate, joinDiagnostics, shortId } from "../lib/format";

interface SettingsProps {
  data: BootstrapPayload;
  themeMode: ThemeMode;
  resolvedTheme: ThemeName;
  themeError: string | null;
  onThemeChange: (mode: ThemeMode) => void;
}

export function SettingsPage({
  data,
  themeMode,
  resolvedTheme,
  themeError,
  onThemeChange,
}: SettingsProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const browser = data.runtime === "browser";

  async function copyDiagnostics() {
    const payload = {
      appVersion: data.appVersion,
      buildProfile: data.buildProfile,
      runtime: data.runtime,
      os: data.os,
      capabilities: data.capabilities,
      paths: data.paths,
      installMeta: {
        ...data.installMeta,
        installId: shortId(data.installMeta.installId, 16),
      },
      storageReady: data.storageReady,
      warnings: data.warnings,
    };
    try {
      const text = joinDiagnostics(payload);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      }
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2200);
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className="page settings-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">SETTINGS / LOCAL CONTROL</span>
          <h1>设置</h1>
          <p>主题、兼容性、数据位置与版本信息集中在这里。</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">v{data.appVersion}</span>
          <span className="status-stamp">
            <span className="status-dot" />
            LOCAL ONLY
          </span>
        </div>
      </header>

      {!data.storageReady && data.storageError ? (
        <div className="notice-banner" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>设置存储需要处理</strong>
            <p>{data.storageError} 主题仍会在当前会话与浏览器存储中生效。</p>
          </div>
        </div>
      ) : null}

      <section className="panel settings-section">
        <div className="panel-head">
          <div>
            <span className="card-index">01 / APPEARANCE</span>
            <h2>界面主题</h2>
          </div>
          <span className="panel-meta">INSTANT / PERSISTENT</span>
        </div>
        <p className="panel-copy">
          选择白底黑字或黑底白字，或跟随 Windows 系统外观。桌面端会写入本地 SQLite 设置；
          主题切换不重启应用。
        </p>
        <ThemePicker mode={themeMode} resolved={resolvedTheme} onChange={onThemeChange} />
        {themeError ? <p className="inline-error">{themeError}</p> : null}
      </section>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="card-index">02 / COMPATIBILITY</span>
              <h2>Windows 兼容性</h2>
            </div>
            <Icon name="shield" size={18} />
          </div>
          <div className="settings-os">
            <span className="tiny-label">DETECTED</span>
            <strong>{data.os.label}</strong>
            <span className="settings-os-note">
              {browser
                ? "浏览器预览不执行系统兼容性判断"
                : data.os.supported
                  ? "核心功能在支持范围内"
                  : "低于当前版本的最低支持要求"}
            </span>
            <span className="settings-os-note">
              音频输出：{data.audio.available ? data.audio.deviceName : "当前不可用"}
            </span>
          </div>
          <div className="settings-capabilities">
            {data.capabilities.map((gate) => (
              <CapabilityNotice gate={gate} key={gate.id} />
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="card-index">03 / INSTALL</span>
              <h2>安装与卸载</h2>
            </div>
            <Icon name="download" size={18} />
          </div>
          <dl className="settings-list">
            <div>
              <dt>安装包格式</dt>
              <dd>MSI · NSIS</dd>
            </div>
            <div>
              <dt>安装模式</dt>
              <dd>NSIS / MSI 当前用户 · 不安装驱动或服务</dd>
            </div>
            <div>
              <dt>卸载行为</dt>
              <dd>删除应用数据；仅保留一个 uninstall-meta.json</dd>
            </div>
            <div>
              <dt>重复安装</dt>
              <dd>同一用户安装目录与卸载项，不叠加系统级服务</dd>
            </div>
            <div>
              <dt>首次安装</dt>
              <dd>{browser ? "浏览器预览不写入安装元信息" : formatUnixDate(data.installMeta.firstInstalledAtUnix)}</dd>
            </div>
          </dl>
          <p className="panel-note">
            卸载清理由安装器在移除程序文件前调用本应用的
            <code>--uninstall-cleanup</code>命令完成。用户媒体文件不会被删除或移动。
          </p>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="card-index">04 / DATA</span>
            <h2>本地数据</h2>
          </div>
          <span className="panel-meta">NO CLOUD</span>
        </div>
        <div className="path-list">
          <div>
            <span className="tiny-label">DATA ROOT</span>
            <code>{data.paths.dataRoot}</code>
          </div>
          <div>
            <span className="tiny-label">DATABASE</span>
            <code>{data.paths.database}</code>
          </div>
          <div>
            <span className="tiny-label">UNINSTALL META</span>
            <code>{data.paths.uninstallMeta}</code>
          </div>
          <div>
            <span className="tiny-label">INSTALL ID</span>
            <code>{data.installMeta.installId}</code>
          </div>
        </div>
        <p className="panel-note">
          原始音视频文件只以路径引用，Auralis 不会把它们复制到应用数据目录。卸载后不会留下媒体副本或缓存。
        </p>
      </section>

      <section className="panel version-panel">
        <div className="panel-head">
          <div>
            <span className="card-index">05 / VERSION</span>
            <h2>版本与诊断</h2>
          </div>
          <span className="version-orbit">v{data.appVersion}</span>
        </div>
        <div className="version-grid">
          <div>
            <span className="tiny-label">APP VERSION</span>
            <strong className="mono">{data.appVersion}</strong>
          </div>
          <div>
            <span className="tiny-label">BUILD PROFILE</span>
            <strong className="mono">{formatBuild(data.buildProfile)}</strong>
          </div>
          <div>
            <span className="tiny-label">SCHEMA</span>
            <strong className="mono">{data.schemaVersion ? `v${data.schemaVersion} · SQLite` : "—"}</strong>
          </div>
          <div>
            <span className="tiny-label">UNINSTALL META</span>
            <strong className="mono">1 FILE</strong>
          </div>
        </div>
        <div className="version-actions">
          <button type="button" className="button button-primary" onClick={copyDiagnostics}>
            <Icon name="copy" size={15} />
            {copyState === "copied" ? "已复制" : "复制诊断信息"}
          </button>
          <span className="copy-status" role="status" aria-live="polite">
            {copyState === "failed"
              ? "复制失败，请检查系统剪贴板权限。"
              : copyState === "copied"
                ? "诊断信息已复制，不含音频内容。"
                : "包含版本、系统、能力与路径，不含音频内容。"}
          </span>
        </div>
      </section>

      <footer className="page-foot">
        <span>聆境 Auralis · 本地优先</span>
        <span>SEMVER {data.appVersion} / SCHEMA {data.schemaVersion ?? "—"} / WINDOWS 10–11</span>
      </footer>
    </div>
  );
}


