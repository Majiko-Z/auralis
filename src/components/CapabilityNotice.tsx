import { t } from "../lib/i18n";
import type { CapabilityGate } from "../types";
import { Icon } from "./Icon";

interface CapabilityNoticeProps {
  gate: CapabilityGate;
  compact?: boolean;
}

export function capabilityIsUnknown(gate: CapabilityGate): boolean {
  return gate.current.includes(t("浏览器预览")) || gate.current.includes(t("无法读取"));
}

export function CapabilityNotice({ gate, compact = false }: CapabilityNoticeProps) {
  const unknown = capabilityIsUnknown(gate);
  const stateClass = gate.available ? "is-available" : unknown ? "is-unknown" : "is-blocked";
  const compactLabel = gate.available ? t("当前系统可用") : unknown ? t("检测不可用") : t("当前系统不可用");

  if (compact) {
    return (
      <div className={`capability-compact ${stateClass}`}>
        <span className="capability-dot" aria-hidden="true" />
        <span>{compactLabel}</span>
      </div>
    );
  }

  return (
    <div className={`capability-notice ${stateClass}`} role="note">
      <div className="capability-notice-head">
        <span className="capability-icon">
          <Icon name={gate.available ? "check" : unknown ? "info" : "alert"} size={15} />
        </span>
        <div>
          <strong>{gate.available ? t("当前系统支持") : unknown ? t("当前无法检测") : t("系统版本不足")}</strong>
          <p>{gate.reason}</p>
        </div>
      </div>
      <dl className="capability-meta">
        <div>
          <dt>{t("最低要求")}</dt>
          <dd>{gate.minimum}</dd>
        </div>
        <div>
          <dt>{t("当前系统")}</dt>
          <dd>{gate.current}</dd>
        </div>
        {gate.alternative ? (
          <div>
            <dt>{t("替代方式")}</dt>
            <dd>{gate.alternative}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
