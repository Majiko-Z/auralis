import { t } from "../lib/i18n";
import type { BootstrapPayload, PageId } from "../types";
import type { MilestonePage } from "../lib/pages";
import { CapabilityNotice } from "../components/CapabilityNotice";
import { Icon } from "../components/Icon";

interface PlaceholderProps {
  meta: MilestonePage;
  data: BootstrapPayload;
  onNavigate: (page: PageId) => void;
}

export function PlaceholderPage({ meta, data, onNavigate }: PlaceholderProps) {
  const gate = meta.capabilityId
    ? data.capabilities.find((item) => item.id === meta.capabilityId)
    : undefined;

  return (
    <div className="page placeholder-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">PLANNED MODULE / {meta.milestone}</span>
          <h1>{meta.title}</h1>
          <p>{meta.description}</p>
        </div>
        <span className="version-stamp">{meta.milestone}</span>
      </header>

      <section className="placeholder-hero">
        <div className="placeholder-grid" aria-hidden="true" />
        <span className="placeholder-milestone">{meta.milestone}</span>
        <div className="placeholder-content">
          <span className="card-index">MODULE / NOT YET CONNECTED</span>
          <h2>{t("这个模块还没有接入音频引擎。")}</h2>
          <p>
            {t("M0 只交付桌面基座，不伪造可播放状态。")}{meta.title} {t("会在")} {meta.milestone}
            {t("按垂直切片实现，并与当前主题、版本和安装机制保持一致。")}
          </p>
          <button type="button" className="button button-primary" onClick={() => onNavigate("overview")}>
            {t("返回概览")}
            <Icon name="arrow-right" size={15} />
          </button>
        </div>
      </section>

      {gate ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="card-index">SYSTEM CAPABILITY</span>
              <h2>{t("系统能力检查")}</h2>
            </div>
            <Icon name={gate.available ? "check" : "alert"} size={18} />
          </div>
          <CapabilityNotice gate={gate} />
          <p className="panel-note">
            {gate.available
              ? t("当前系统满足功能要求；音频链路将在对应里程碑接入。")
              : t("入口保持可见，并给出最低版本、当前系统与替代方案；不会用灰按钮隐藏原因。")}
          </p>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="card-index">PLANNED SCOPE</span>
            <h2>{t("里程碑范围")}</h2>
          </div>
          <span className="panel-meta">{meta.milestone}</span>
        </div>
        <ul className="planned-list">
          {meta.items.map((item) => (
            <li key={item}>
              <span className="planned-mark" />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <footer className="page-foot">
        <span>{t("聆境 Auralis · 按里程碑接入")}</span>
        <span>NO FAKE AUDIO STATE</span>
      </footer>
    </div>
  );
}
