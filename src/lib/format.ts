import { t } from "./i18n";
export function formatUnixDate(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return t("未知");
  }
  const date = new Date(seconds * 1000);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function shortId(value: string, visible = 8): string {
  if (!value) return "—";
  if (value.length <= visible) return value;
  return `${value.slice(0, visible)}…`;
}

export function formatBuild(profile: string): string {
  if (profile === "release") return "release";
  if (profile === "debug") return "debug";
  return "browser preview";
}

export function joinDiagnostics(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
