import { t } from "../lib/i18n";
import { useRef } from "react";
import { useFocusTrap } from "../hooks/useFocusTrap";
import type { PageId } from "../types";
import { Icon } from "./Icon";

const steps = [
  {
    index: "01",
    icon: "library" as const,
    title: t("把音乐或音效放进来"),
    copy: t("在音乐库导入本地文件；选中后可以先预览，再分配到 16 个播放槽位。"),
  },
  {
    index: "02",
    icon: "routing" as const,
    title: t("选择播放到哪"),
    copy: t("在音效播放页选择扬声器/耳机；要送进游戏或聊天软件，设置语音输出为 CABLE Input。"),
  },
  {
    index: "03",
    icon: "soundboard" as const,
    title: t("给常用音效设快捷键"),
    copy: t("设置 → 全局快捷键，为每个槽位录制自己的组合键；窗口最小化后仍可触发。"),
  },
];

export function Onboarding({
  onFinish,
}: {
  onFinish: (destination?: PageId) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, onFinish);

  return (
    <div className="onboarding-overlay" role="presentation">
      <div
        className="onboarding-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <header className="onboarding-head">
          <span className="eyebrow">FIRST RUN</span>
          <h2 id="onboarding-title">{t("三件事，开始使用聆境")}</h2>
          <p>{t("本地优先，不上传素材。任何时候都可以在设置里重新调整。")}</p>
        </header>
        <ol className="onboarding-steps">
          {steps.map((step) => (
            <li key={step.index}>
              <span className="onboarding-index">{step.index}</span>
              <span className="onboarding-icon">
                <Icon name={step.icon} size={16} />
              </span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.copy}</p>
              </div>
            </li>
          ))}
        </ol>
        <footer className="onboarding-actions">
          <button
            type="button"
            className="button button-ghost onboarding-close"
            onClick={() => onFinish()}
          >
            {t("稍后设置")}
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => onFinish("settings")}
          >
            {t("音频设置")}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onFinish("library")}
          >
            <Icon name="library" size={13} />
            {t("去导入音频")}
          </button>
        </footer>
      </div>
    </div>
  );
}
