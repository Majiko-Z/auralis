import { t } from "../lib/i18n";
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
  { id: "M0", title: t("安装与卸载"), note: t("MSI / NSIS，本地数据"), state: t("可用") },
  { id: "M1", title: t("音效播放"), note: t("点按、输出设备、全局快捷键"), state: t("可用") },
  { id: "M2", title: t("音乐库"), note: t("导入、分区、标签、搜索"), state: t("可用") },
  { id: "M3", title: t("应用音频转发"), note: t("应用 A → 应用 B，配置自动恢复"), state: "Win11" },
  { id: "M4", title: t("后台与体验"), note: t("托盘、最小化后台、快捷键录制"), state: t("可用") },
  { id: "M5", title: t("发布"), note: t("安装包、校验值、GitHub Release"), state: t("进行中") },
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
          <span className="eyebrow">LOCAL AUDIO WORKSPACE</span>
          <h1>{t("概览")}</h1>
          <p>{t("从这里进入音效播放、音乐库和应用音频转发；当前输出与快捷键状态会在这里汇总。")}</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">v{data.appVersion}</span>
          <span className="status-stamp">
            <span className="status-dot" />
            LOCAL ONLY
          </span>
        </div>
      </header>

      {warnings.length > 0 ? (
        <div className="notice-banner" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>{t("运行时有需要留意的状态")}</strong>
            <p>{warnings.join("；")}</p>
          </div>
        </div>
      ) : null}

      {data.runtime === "browser" ? (
        <div className="notice-banner is-quiet" role="status">
          <Icon name="info" size={16} />
          <div>
            <strong>{t("浏览器预览模式")}</strong>
            <p>{t("当前只渲染界面，不读取 Windows 版本，也不写入本地设置。桌面应用会使用真实系统信息。")}</p>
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
            {t("本地播放，")}
            <br />
            {t("直接送到你选的设备。")}
          </h2>
          <p>
            {t("在音效播放里选择音效和输出设备；在音乐库整理素材；在应用音频转发里把 应用 A 的声音送到应用 B。音频文件只被引用路径，原始文件不会被修改。")}
          </p>
          <div className="hero-actions">
            <button type="button" className="button button-primary" onClick={() => onNavigate("library")}>
              {t("打开音乐库")}
              <Icon name="arrow-right" size={15} />
            </button>
            <button type="button" className="button button-ghost" onClick={scrollToMilestones}>
              {t("查看功能状态")}
            </button>
          </div>
          <div className="hero-tags" aria-label={t("本地能力")}>
            <span>{t("本地文件")}</span>
            <span>{t("16 个槽位")}</span>
            <span>{t("VB-CABLE 可选")}</span>
            <span>{t("全局快捷键")}</span>
          </div>
        </div>
        <div className="hero-mark" aria-hidden="true">
          <span className="hero-index">LOCAL</span>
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

      <section className="quick-grid" aria-label={t("系统状态")}>
        <article className="info-card">
          <div className="card-index">01 / SYSTEM</div>
          <div className="info-card-head">
            <Icon name="monitor" size={17} />
            <h2>{t("系统")}</h2>
          </div>
          <dl className="data-list">
            <div>
              <dt>{t("操作系统")}</dt>
              <dd>{data.os.label}</dd>
            </div>
            <div>
              <dt>{t("架构")}</dt>
              <dd>{data.os.architecture}</dd>
            </div>
            <div>
              <dt>{t("兼容性")}</dt>
              <dd>
                {browser
                  ? t("浏览器预览不执行系统判断")
                  : data.os.supported
                    ? "Windows 10 22H2 / Windows 11"
                    : t("当前系统低于最低要求")}
              </dd>
            </div>
          </dl>
        </article>

        <article className="info-card">
          <div className="card-index">02 / CAPABILITY</div>
          <div className="info-card-head">
            <Icon name="shield" size={17} />
            <h2>{t("能力门控")}</h2>
          </div>
          {captureGate ? (
            <>
              <CapabilityNotice gate={captureGate} compact />
              <p className="capability-line">
                {browser
                  ? t("浏览器预览不执行能力判断")
                  : captureGate.available
                    ? t("应用级采集可用")
                    : t("应用级采集不可用")}{" "}
                {t("· 最低")} {captureGate.minimum}
              </p>
              <button type="button" className="text-link" onClick={() => onNavigate("capture")}>
                {t("查看应用转发")} <Icon name="arrow-right" size={13} />
              </button>
            </>
          ) : null}
        </article>

        <article className="info-card">
          <div className="card-index">03 / INSTALL</div>
          <div className="info-card-head">
            <Icon name="download" size={17} />
            <h2>{t("安装与清理")}</h2>
          </div>
          <dl className="data-list">
            <div>
              <dt>{t("安装包")}</dt>
              <dd>MSI + NSIS</dd>
            </div>
            <div>
              <dt>{t("卸载保留")}</dt>
              <dd>{t("1 个元信息文件")}</dd>
            </div>
            <div>
              <dt>{t("安装 ID")}</dt>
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
              <h2>{t("白底黑字，或黑底白字。")}</h2>
            </div>
            <Icon name={themeMode === "dark" ? "moon" : themeMode === "light" ? "sun" : "monitor"} size={18} />
          </div>
          <p className="panel-copy">{t("主题立即生效，并在下次启动时恢复。选择“跟随系统”会跟随 Windows 外观。")}</p>
          <ThemePicker mode={themeMode} resolved={resolvedTheme} onChange={onThemeChange} />
          {themeError ? <p className="inline-error">{themeError}</p> : null}
        </article>

        <article className="panel milestones-panel" id="milestones">
          <div className="panel-head">
            <div>
              <span className="card-index">05 / FEATURES</span>
              <h2>{t("功能状态")}</h2>
            </div>
            <span className="panel-meta">LOCAL / READY</span>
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
            <h2>{t("数据与版本")}</h2>
          </div>
          <span className="panel-meta">LOCAL / SEMVER</span>
        </div>
        <div className="data-panel-grid">
          <div className="data-path">
            <span>{t("应用数据")}</span>
            <code>{data.paths.dataRoot}</code>
          </div>
          <div className="data-path">
            <span>{t("数据库")}</span>
            <code>{data.paths.database}</code>
          </div>
          <div className="data-path">
            <span>{t("卸载元信息")}</span>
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
        <span>{t("聆境 Auralis · 本地音效播放与转发")}</span>
        <span>LOCAL-FIRST / NO CLOUD / NO DRIVERS</span>
      </footer>
    </div>
  );
}
