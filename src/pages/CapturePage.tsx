import { t } from "../lib/i18n";
import { useCallback, useEffect, useState } from "react";
import type {
  AppCaptureConfig,
  AppCaptureStatus,
  AudioSessionInfo,
  BootstrapPayload,
  LoopbackStatus,
} from "../types";
import {
  getAppCaptures,
  getAudioSessions,
  getLoopbackStatus,
  getSavedAppCaptures,
  restoreAppCaptures,
  isDesktopRuntime,
  setAppCaptureMute,
  setAppCaptureRoute,
  startAppCapture,
  startLoopback,
  stopAllAppCaptures,
  stopAppCapture,
  stopLoopback,
} from "../api";
import { Icon } from "../components/Icon";

const idle: LoopbackStatus = {
  running: false,
  available: false,
  peak: 0,
  rms: 0,
  sampleRate: 48_000,
  channels: 2,
  error: null,
};

export function CapturePage({ data }: { data: BootstrapPayload }) {
  const desktop = isDesktopRuntime();
  const [status, setStatus] = useState<LoopbackStatus>(idle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appCaptures, setAppCaptures] = useState<AppCaptureStatus[]>([]);
  const [savedCaptures, setSavedCaptures] = useState<AppCaptureConfig[]>([]);
  const [sessions, setSessions] = useState<AudioSessionInfo[]>([]);
  const [appPid, setAppPid] = useState(0);
  const [appGain, setAppGain] = useState(0.8);
  const [appDelay, setAppDelay] = useState(0);
  const [appRoute, setAppRoute] = useState<"main" | "voice" | "both">("voice");
  const [appBusy, setAppBusy] = useState(false);
  const capability = data.capabilities.find((item) => item.id === "per-application-capture");

  const refresh = useCallback(async () => {
    if (!desktop) return;
    try {
      const next = await getLoopbackStatus();
      setStatus(next);
      setError(next.error);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [desktop]);

  useEffect(() => {
    void refresh();
    if (!desktop) return;
    const timer = window.setInterval(() => void refresh(), 500);
    return () => window.clearInterval(timer);
  }, [desktop, refresh]);

  useEffect(() => {
    if (!desktop) return;
    const load = () => {
      void getAudioSessions().then((list) => {
        setSessions(list);
        setAppPid((current) => current || list.find((item) => item.direction === "output")?.pid || 0);
      });
      void getAppCaptures().then(setAppCaptures);
      void getSavedAppCaptures().then(setSavedCaptures);
    };
    load();
    const timer = window.setInterval(load, 2500);
    return () => window.clearInterval(timer);
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
    void restoreAppCaptures().then(setAppCaptures).catch(() => undefined);
  }, [desktop]);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const next = status.running ? await stopLoopback() : await startLoopback();
      setStatus(next);
      if (next.error) setError(next.error);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addApp() {
    if (appPid === 0) return;
    setAppBusy(true);
    setError(null);
    try {
      setAppCaptures(await startAppCapture(appPid, appGain, appDelay, appRoute));
      setSavedCaptures(await getSavedAppCaptures());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAppBusy(false);
    }
  }

  async function toggleMute(pid: number, muted: boolean) {
    setAppBusy(true);
    try {
      setAppCaptures(await setAppCaptureMute(pid, muted));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAppBusy(false);
    }
  }

  async function changeRoute(pid: number, route: string) {
    setAppBusy(true);
    try {
      setAppCaptures(await setAppCaptureRoute(pid, route));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAppBusy(false);
    }
  }

  async function removeApp(pid: number) {
    setAppBusy(true);
    try {
      setAppCaptures(await stopAppCapture(pid));
      setSavedCaptures(await getSavedAppCaptures());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAppBusy(false);
    }
  }

  async function removeAll() {
    setAppBusy(true);
    try {
      setAppCaptures(await stopAllAppCaptures());
      setSavedCaptures(await getSavedAppCaptures());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAppBusy(false);
    }
  }

  const outputApps = sessions
    .filter((session) => session.direction === "output")
    .filter((session, index, list) => list.findIndex((item) => item.pid === session.pid) === index);
  const runningPids = new Set(appCaptures.map((capture) => capture.pid));

  return (
    <div className="page capture-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">APP AUDIO / A → B</span>
          <h1>{t("应用音频转发")}</h1>
          <p>{t("把应用 A 正在播放的声音，通过虚拟麦克风送进应用 B。配置会保存，源应用下次启动后自动恢复。")}</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">LOOPBACK / {appCaptures.length} APPS</span>
          <span className="status-stamp">
            <span className={`status-dot ${status.running || appCaptures.length > 0 ? "is-warm" : ""}`} />
            {desktop ? (status.running || appCaptures.length > 0 ? "CAPTURING" : "IDLE") : "PREVIEW"}
          </span>
        </div>
      </header>

      <div className="capture-grid">
        <section className="panel capture-panel">
          <div className="panel-head">
            <div>
              <span className="card-index">01 / SYSTEM LOOPBACK</span>
              <h2>{t("系统整体回环")}</h2>
            </div>
            <Icon name="capture" size={17} />
          </div>
          <p className="section-copy">
            {t("从默认输出设备回环读取系统混音，只计算峰值/RMS，不把采集音频直接送入语音输出。")}
          </p>

          <div
            className="capture-meter"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(status.peak * 100)}
            aria-label={t("回环峰值 {0}%", [Math.round(status.peak * 100)])}
          >
            <span style={{ width: `${Math.round(status.peak * 100)}%` }} />
            <i style={{ left: `${Math.round(status.rms * 100)}%` }} />
          </div>
          <div className="capture-readout">
            <span>PEAK {Math.round(status.peak * 100)}%</span>
            <span>RMS {Math.round(status.rms * 100)}%</span>
            <span>
              {status.sampleRate / 1000} kHz / {status.channels} ch
            </span>
          </div>

          <div className="capture-actions">
            <button
              type="button"
              className={`button ${status.running ? "button-ghost" : "button-primary"}`}
              onClick={() => void toggle()}
              disabled={!desktop || busy}
            >
              <Icon name={status.running ? "stop" : "capture"} size={13} />
              {busy ? t("处理中…") : status.running ? t("停止系统采集") : t("开始系统采集")}
            </button>
            <small>
              {!desktop
                ? t("浏览器预览不打开 Windows 回环。")
                : status.running
                  ? t("正在读取默认输出设备；独占模式或受保护内容可能读不到。")
                  : t("系统整体回环可与应用转发同时运行。")}
            </small>
          </div>

          {error ? <p className="inline-error">{error}</p> : null}
        </section>

        <section className="panel capture-panel">
          <div className="panel-head">
            <div>
              <span className="card-index">02 / APP AUDIO ROUTING</span>
              <h2>{t("应用 A → 应用 B")}</h2>
            </div>
            <span className="panel-meta">APP AUDIO / {appCaptures.length > 0 ? `${appCaptures.length} LIVE` : "IDLE"}</span>
          </div>
          <p className="section-copy">
            {t("在下面选择要转发的源应用 A。路由选“语音输出”，然后在目标应用 B 的麦克风设置里选择 CABLE Output。保存后，A 再次运行时自动恢复。")}
          </p>
          <p className="panel-note">
            {t("已保存")} {savedCaptures.length} {t("条转发配置")}
            {savedCaptures.length > 0
              ? `：${savedCaptures.map((capture) => capture.processName).join("、")}`
              : t("。配置后重启 Auralis 不需要重新添加。")}
          </p>
          <p className="panel-note">
            {t("目标应用 B：麦克风输入选择")} <code>CABLE Output</code>{t("；Auralis 的语音输出选择")} <code>CABLE Input</code>。
          </p>
          {capability?.available ? (
            <>
              <div className="app-add-row">
                <label className="app-picker">
                  <span>{t("源应用 A")}</span>
                  <select
                    value={appPid}
                    onChange={(event) => setAppPid(Number(event.target.value))}
                    disabled={!desktop || appBusy}
                  >
                    {outputApps.map((session) => (
                      <option key={session.pid} value={session.pid}>
                        {session.processName} · PID {session.pid}
                        {runningPids.has(session.pid) ? t(" · 已采集") : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="app-gain">
                  <span>{t("增益")} {Math.round(appGain * 100)}%</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={appGain}
                    onChange={(event) => setAppGain(Number(event.target.value))}
                    disabled={!desktop || appBusy}
                  />
                </label>
                <label className="app-gain">
                  <span>{t("延迟")} {appDelay} ms</span>
                  <input
                    type="range"
                    min="0"
                    max="500"
                    step="10"
                    value={appDelay}
                    onChange={(event) => setAppDelay(Number(event.target.value))}
                    disabled={!desktop || appBusy}
                  />
                </label>
                <label className="app-gain">
                  <span>{t("路由")}</span>
                  <select
                    value={appRoute}
                    onChange={(event) => setAppRoute(event.target.value as "main" | "voice" | "both")}
                    disabled={!desktop || appBusy}
                  >
                    <option value="voice">{t("语音输出")}</option>
                    <option value="main">{t("主输出")}</option>
                    <option value="both">{t("双路")}</option>
                  </select>
                </label>
              </div>
              <div className="capture-actions app-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void addApp()}
                  disabled={!desktop || appBusy || appPid === 0 || runningPids.has(appPid)}
                >
                  <Icon name="plus" size={13} />
                  {t("添加应用")}
                </button>
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => void removeAll()}
                  disabled={!desktop || appBusy || appCaptures.length === 0}
                >
                  {t("全部停止并清除")}
                </button>
              </div>

              <div className="app-capture-list">
                {appCaptures.length === 0 ? (
                  <p className="session-empty">{t("当前没有应用转发。")}</p>
                ) : (
                  appCaptures.map((capture) => (
                    <div className="app-capture-row" key={capture.pid}>
                      <span className={`session-state ${capture.running ? "is-active" : ""}`} />
                      <div className="app-capture-copy">
                        <strong>
                          {sessions.find((session) => session.pid === capture.pid)?.processName ??
                            `PID ${capture.pid}`}
                        </strong>
                        <small>
                          {capture.frames} FRAMES · PEAK {Math.round(capture.peak * 100)}% · GAIN{" "}
                          {Math.round(capture.gain * 100)}% · DELAY {Math.round(capture.delayMs)} ms
                          {capture.muted ? " · MUTED" : ""}
                        </small>
                        <div className="mini-meter">
                          <span style={{ width: `${Math.round(capture.peak * 100)}%` }} />
                        </div>
                      </div>
                      <select
                        className="app-route-select"
                        value={capture.route}
                        onChange={(event) => void changeRoute(capture.pid, event.target.value)}
                        disabled={appBusy}
                        aria-label={t("PID {0} 路由", [capture.pid])}
                      >
                        <option value="voice">{t("语音")}</option>
                        <option value="main">{t("主输出")}</option>
                        <option value="both">{t("双路")}</option>
                      </select>
                      <button
                        type="button"
                        className={`app-mute ${capture.muted ? "is-muted" : ""}`}
                        aria-pressed={capture.muted}
                        onClick={() => void toggleMute(capture.pid, !capture.muted)}
                        disabled={appBusy}
                      >
                        {capture.muted ? "MUTED" : "MUTE"}
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={t("停止 PID {0}", [capture.pid])}
                        onClick={() => void removeApp(capture.pid)}
                        disabled={appBusy}
                      >
                        <Icon name="close" size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              <dl className="capture-facts">
                <div>
                  <dt>{t("系统能力")}</dt>
                  <dd>{t("不可用")}</dd>
                </div>
                <div>
                  <dt>{t("最低要求")}</dt>
                  <dd>{capability?.minimum ?? "Windows 11 22H2（Build 22621）"}</dd>
                </div>
                <div>
                  <dt>{t("当前系统")}</dt>
                  <dd>{capability?.current ?? data.os.label}</dd>
                </div>
                <div>
                  <dt>{t("替代路径")}</dt>
                  <dd>{capability?.alternative ?? t("系统整体回环")}</dd>
                </div>
              </dl>
              {capability?.reason ? <p className="panel-note">{capability.reason}</p> : null}
            </>
          )}
        </section>
      </div>

      <div className="notice-banner is-quiet">
        <Icon name="shield" size={16} />
        <div>
          <strong>{t("采集边界")}</strong>
          <p>
            {t("采集数据只在本机内存中混音，不落盘、不上传。系统整体回环与多应用转发可同时运行；每个应用有独立增益/延迟，静音/重采样共享。")}
          </p>
        </div>
      </div>

      <footer className="page-foot">
        <span>{t("聆境 Auralis · 应用音频转发")}</span>
        <span>LOOPBACK / MULTI-APP / NO CLOUD</span>
      </footer>
    </div>
  );
}
