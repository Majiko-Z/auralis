import { useEffect, useRef } from "react";
import type { PageId } from "../types";
import { Icon } from "./Icon";

const steps = [
  {
    index: "01",
    icon: "library" as const,
    title: "把声音放进来",
    copy: "媒体库支持拖放、文件夹导入和批量标签。导入后按槽位分配，或直接双击播放。",
  },
  {
    index: "02",
    icon: "routing" as const,
    title: "决定谁听到",
    copy: "设置里选择主输出；需要语音输出时，再启用第二路并做延迟补偿。",
  },
  {
    index: "03",
    icon: "soundboard" as const,
    title: "把热键交给肌肉记忆",
    copy: "默认 Ctrl+Alt+槽位键。冲突的热键会在音效板标出，也可以只用界面操作。",
  },
];

export function Onboarding({
  onFinish,
}: {
  onFinish: (destination?: PageId) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onFinish();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onFinish]);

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
          <span className="eyebrow">FIRST RUN · M4</span>
          <h2 id="onboarding-title">三件事，开始使用聆境</h2>
          <p>本地优先，不上传素材。任何时候都可以在设置里重新调整。</p>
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
            稍后设置
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => onFinish("settings")}
          >
            音频设置
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onFinish("library")}
          >
            <Icon name="library" size={13} />
            去导入音频
          </button>
        </footer>
      </div>
    </div>
  );
}
