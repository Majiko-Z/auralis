import { t } from "../lib/i18n";
import { useCallback, useEffect, useState } from "react";
import type { AudioSessionInfo } from "../types";
import { getAudioSessions, isDesktopRuntime } from "../api";
import { Icon } from "../components/Icon";

function stateLabel(state: string): string {
  if (state === "active") return t("活动中");
  if (state === "inactive") return t("空闲");
  if (state === "expired") return t("已过期");
  return t("未知");
}

export function DevicesPage() {
  const desktop = isDesktopRuntime();
  const [sessions, setSessions] = useState<AudioSessionInfo[]>([]);
  const [loading, setLoading] = useState(desktop);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    if (!desktop) {
      setLoading(false);
      return;
    }
    try {
      const next = await getAudioSessions();
      setSessions(next);
      setError(null);
      setUpdatedAt(new Date());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, [desktop]);

  useEffect(() => {
    void refresh();
    if (!desktop) return;
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [desktop, refresh]);

  const outputs = sessions.filter((session) => session.direction === "output");
  const inputs = sessions.filter((session) => session.direction === "input");
  const active = sessions.filter((session) => session.state === "active").length;
  const apps = new Set(sessions.map((session) => `${session.pid}:${session.processName}`)).size;
  const systemSounds = sessions.filter((session) => session.systemSounds).length;

  return (
    <div className="page devices-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">M3 · AUDIO SESSIONS</span>
          <h1>{t("设备占用")}</h1>
          <p>{t("查看默认输出/输入端点上的音频会话；只读取会话元数据，不读取音频内容。")}</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">{sessions.length} SESSIONS</span>
          <span className="status-stamp">
            <span className={`status-dot ${active > 0 ? "is-warm" : ""}`} />
            {desktop ? "LIVE / 5S" : "PREVIEW"}
          </span>
        </div>
      </header>

      {!desktop ? (
        <div className="notice-banner is-quiet" role="status">
          <Icon name="info" size={16} />
          <div>
            <strong>{t("浏览器预览不读取 Windows 音频会话")}</strong>
            <p>{t("设备占用需要桌面运行时与 Windows Core Audio。")}</p>
          </div>
        </div>
      ) : null}

      <div className="session-toolbar">
        <div className="session-stats">
          <span>{outputs.length} {t("个输出会话")}</span>
          <span>{inputs.length} {t("个输入会话")}</span>
          <span>{apps} {t("个应用")}</span>
          <span>{active} {t("个活动中")}</span>
          <span>{systemSounds} {t("个系统声音")}</span>
        </div>
        <button type="button" className="button button-ghost" onClick={() => void refresh()} disabled={!desktop || loading}>
          <Icon name="refresh" size={12} />
          {loading ? t("读取中…") : t("刷新")}
        </button>
      </div>

      {updatedAt ? <p className="session-updated">{t("最后更新")} {updatedAt.toLocaleTimeString()}</p> : null}
      {error ? <p className="inline-error">{error}</p> : null}

      <div className="session-columns">
        <SessionColumn title={t("输出 / RENDER")} direction="output" sessions={outputs} loading={loading} desktop={desktop} />
        <SessionColumn title={t("输入 / CAPTURE")} direction="input" sessions={inputs} loading={loading} desktop={desktop} />
      </div>

      <div className="notice-banner is-quiet session-privacy">
        <Icon name="shield" size={16} />
        <div>
          <strong>{t("隐私与边界")}</strong>
          <p>
            {t("这里只枚举 Windows 音频会话的进程、状态与系统声音标记，不读取流内容。独占模式、ASIO/内核流和部分跨进程会话可能不可见。")}
          </p>
        </div>
      </div>

      <footer className="page-foot">
        <span>{t("聆境 Auralis · M3 设备占用")}</span>
        <span>METADATA ONLY / NO AUDIO CONTENT</span>
      </footer>
    </div>
  );
}

function SessionColumn({
  title,
  direction,
  sessions,
  loading,
  desktop,
}: {
  title: string;
  direction: "output" | "input";
  sessions: AudioSessionInfo[];
  loading: boolean;
  desktop: boolean;
}) {
  return (
    <section className="panel session-panel" aria-label={t("{0} 音频会话", [title])}>
      <div className="panel-head">
        <div>
          <span className="card-index">{title}</span>
          <h2>{direction === "output" ? t("正在播放到默认输出") : t("正在使用默认输入")}</h2>
        </div>
        <span className="panel-meta">{sessions.length}</span>
      </div>
      {loading && sessions.length === 0 ? (
        <p className="session-empty">{t("正在读取音频会话…")}</p>
      ) : sessions.length === 0 ? (
        <p className="session-empty">
          {desktop ? t("当前没有可见会话。") : t("浏览器预览不读取会话。")}
        </p>
      ) : (
        <div className="session-list">
          {sessions.map((session, index) => (
            <div className="session-row" key={`${session.direction}-${session.pid}-${index}`}>
              <span className={`session-state is-${session.state}`} aria-hidden="true" />
              <div className="session-copy">
                <strong title={session.processName}>{session.processName}</strong>
                <small>
                  PID {session.pid} · {session.device}
                  {session.systemSounds ? t(" · 系统声音") : ""}
                </small>
              </div>
              <span className={`session-badge is-${session.state}`}>{stateLabel(session.state)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
