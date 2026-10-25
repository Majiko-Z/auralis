import type { BootstrapPayload, PageId, ThemeMode, ThemeName } from "../types";
import { formatUnixDate, shortId } from "../lib/format";
import { ThemePicker } from "../components/ThemePicker";
import { CapabilityNotice } from "../components/CapabilityNotice";
import { Icon } from "../components/Icon";

interface OverviewProps {
  data: BootstrapPayload;
  themeMode: ThemeMode;
  resolvedTheme: ThemeName;
  themeError: string | null;
  onThemeChange: (mode: ThemeMode) => void;
  onNavigate: (page: PageId) => void;
}

const milestones = [
  { id: "M0", title: "工程基座", note: "安装 / 卸载 / 主题 / 版本", state: "已完成" },
  { id: "M1", title: "音效板", note: "导入 / 播放 / 音量 / 快捷键", state: "进行中" },
  { id: "M2", title: "媒体库", note: "分区、搜索与格式", state: "下一步" },
  { id: "M3", title: "路由与采集", note: "双输出、设备占用", state: "计划" },
  { id: "M4", title: "Beta", note: "兼容性与体验打磨", state: "计划" },
  { id: "M5", title: "1.0", note: "发布与硬化", state: "计划" },
];

export function OverviewPage({
  data,
  themeMode,
  resolvedTheme,
  themeError,
  onThemeChange,
  onNavigate,
}: OverviewProps) {
  const captureGate = data.capabilities.find((gate) => gate.id === "per-application-capture");
  const browser = data.runtime === "browser";
  const warnings = [...data.warnings, ...(data.storageError ? [data.storageError] : [])];

  function scrollToMilestones() {
    document.getElementById("milestones")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
  }

  return (
    <div className="page overview-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">M1 · LOCAL PLAYBACK</span>
          <h1>本地工作台</h1>
          <p>基座已验证；现在音效板可以用本地文件和默认输出真正发声。</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">v{data.appVersion}</span>
          <span className="status-stamp">
            <span className="status-dot" />
            M1 ACTIVE
          </span>
        </div>
      </header>

      {warnings.length > 0 ? (
        <div className="notice-banner" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>运行时有需要留意的状态</strong>
            <p>{warnings.join("；")}</p>
          </div>
        </div>
      ) : null}

      {data.runtime === "browser" ? (
        <div className="notice-banner is-quiet" role="status">
          <Icon name="info" size={16} />
          <div>
            <strong>浏览器预览模式</strong>
            <p>当前只渲染界面，不读取 Windows 版本，也不写入本地设置。桌面应用会使用真实系统信息。</p>
          </div>
        </div>
      ) : null}

      <section className="hero-card">
        <div className="hero-copy">
          <div className="hero-kicker">
            <span>FOUNDATION / 001</span>
            <span>{data.runtime === "desktop" ? "DESKTOP" : "PREVIEW"}</span>
          </div>
          <h2>
            可安装、可播放、
            <br />
            可清理的本地工作台。
          </h2>
          <p>
            M0 把安装、卸载、主题与版本做成了可靠地基；M1 接入 Symphonia 解码、默认
            WASAPI 输出与 16 槽音效板。音频文件只被路径引用，原始文件不会被修改。
          </p>
          <div className="hero-actions">
            <button type="button" className="button button-primary" onClick={() => onNavigate("settings")}>
              打开设置
              <Icon name="arrow-right" size={15} />
            </button>
            <button type="button" className="button button-ghost" onClick={scrollToMilestones}>
              查看里程碑
            </button>
          </div>
          <div className="hero-tags" aria-label="M0 能力标签">
            <span>MSI + NSIS</span>
            <span>SYMPHONIA</span>
            <span>WASAPI</span>
            <span>SQLITE</span>
          </div>
        </div>
        <div className="hero-mark" aria-hidden="true">
          <span className="hero-index">M1</span>
          <img
            src={resolvedTheme === "light" ? "/auralis-mark-inverse.svg" : "/auralis-mark.svg"}
            alt=""
            width={116}
            height={116}
          />
          <div className="hero-register hero-register-tl" />
          <div className="hero-register hero-register-br" />
          <span className="hero-mark-label">AURALIS / PRINT SYSTEM</span>
        </div>
      </section>

      <section className="quick-grid" aria-label="系统状态">
        <article className="info-card">
          <div className="card-index">01 / SYSTEM</div>
          <div className="info-card-head">
            <Icon name="monitor" size={17} />
            <h2>系统</h2>
          </div>
          <dl className="data-list">
            <div>
              <dt>操作系统</dt>
              <dd>{data.os.label}</dd>
            </div>
            <div>
              <dt>架构</dt>
              <dd>{data.os.architecture}</dd>
            </div>
            <div>
              <dt>兼容性</dt>
              <dd>
                {browser
                  ? "浏览器预览不执行系统判断"
                  : data.os.supported
                    ? "Windows 10 22H2 / Windows 11"
                    : "当前系统低于最低要求"}
              </dd>
            </div>
          </dl>
        </article>

        <article className="info-card">
          <div className="card-index">02 / CAPABILITY</div>
          <div className="info-card-head">
            <Icon name="shield" size={17} />
            <h2>能力门控</h2>
          </div>
          {captureGate ? (
            <>
              <CapabilityNotice gate={captureGate} compact />
              <p className="capability-line">
                {browser
                  ? "浏览器预览不执行能力判断"
                  : captureGate.available
                    ? "应用级采集可用"
                    : "应用级采集不可用"}{" "}
                · 最低 {captureGate.minimum}
              </p>
              <button type="button" className="text-link" onClick={() => onNavigate("capture")}>
                查看应用采集 <Icon name="arrow-right" size={13} />
              </button>
            </>
          ) : null}
        </article>

        <article className="info-card">
          <div className="card-index">03 / INSTALL</div>
          <div className="info-card-head">
            <Icon name="download" size={17} />
            <h2>安装与清理</h2>
          </div>
          <dl className="data-list">
            <div>
              <dt>安装包</dt>
              <dd>MSI + NSIS</dd>
            </div>
            <div>
              <dt>卸载保留</dt>
              <dd>1 个元信息文件</dd>
            </div>
            <div>
              <dt>安装 ID</dt>
              <dd className="mono" title={data.installMeta.installId}>
                {shortId(data.installMeta.installId, 12)}
              </dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="two-column">
        <article className="panel theme-panel">
          <div className="panel-head">
            <div>
              <span className="card-index">04 / APPEARANCE</span>
              <h2>白底黑字，或黑底白字。</h2>
            </div>
            <Icon name={themeMode === "dark" ? "moon" : themeMode === "light" ? "sun" : "monitor"} size={18} />
          </div>
          <p className="panel-copy">主题立即生效，并在下次启动时恢复。选择“跟随系统”会跟随 Windows 外观。</p>
          <ThemePicker mode={themeMode} resolved={resolvedTheme} onChange={onThemeChange} />
          {themeError ? <p className="inline-error">{themeError}</p> : null}
        </article>

        <article className="panel milestones-panel" id="milestones">
          <div className="panel-head">
            <div>
              <span className="card-index">05 / ROADMAP</span>
              <h2>里程碑</h2>
            </div>
            <span className="panel-meta">6 PHASES</span>
          </div>
          <ol className="milestone-list">
            {milestones.map((item) => (
              <li className={item.id === "M1" ? "is-current" : item.id === "M0" ? "is-done" : ""} key={item.id}>
                <span className="milestone-node" aria-hidden="true">
                  {item.id === "M0" ? <Icon name="check" size={11} /> : <span />}
                </span>
                <span className="milestone-id">{item.id}</span>
                <span className="milestone-copy">
                  <strong>{item.title}</strong>
                  <small>{item.note}</small>
                </span>
                <span className="milestone-state">
                  {item.state}
                </span>
              </li>
            ))}
          </ol>
        </article>
      </section>

      <section className="panel data-panel">
        <div className="panel-head">
          <div>
            <span className="card-index">06 / DATA &amp; VERSION</span>
            <h2>数据与版本</h2>
          </div>
          <span className="panel-meta">LOCAL / SEMVER</span>
        </div>
        <div className="data-panel-grid">
          <div className="data-path">
            <span>应用数据</span>
            <code>{data.paths.dataRoot}</code>
          </div>
          <div className="data-path">
            <span>数据库</span>
            <code>{data.paths.database}</code>
          </div>
          <div className="data-path">
            <span>卸载元信息</span>
            <code>{data.paths.uninstallMeta}</code>
          </div>
          <div className="data-side">
            <span className="tiny-label">FIRST INSTALL</span>
            <strong>{browser ? "—" : formatUnixDate(data.installMeta.firstInstalledAtUnix)}</strong>
            <span className="tiny-label">BUILD PROFILE</span>
            <strong>{data.buildProfile}</strong>
          </div>
        </div>
      </section>

      <footer className="page-foot">
        <span>聆境 Auralis · M0 基座 / M1 本地播放</span>
        <span>LOCAL-FIRST / NO CLOUD / NO DRIVERS</span>
      </footer>
    </div>
  );
}
