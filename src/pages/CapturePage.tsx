import { useCallback, useEffect, useState } from "react";
import type {
  AppCaptureStatus,
  AudioSessionInfo,
  BootstrapPayload,
  LoopbackStatus,
} from "../types";
import {
  getAppCaptures,
  getAudioSessions,
  getLoopbackStatus,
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
    };
    load();
    const timer = window.setInterval(load, 2500);
    return () => window.clearInterval(timer);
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
          <span className="eyebrow">M3 · AUDIO CAPTURE</span>
          <h1>应用采集</h1>
          <p>系统整体回环与多应用进程回环可同时运行；每个应用独立增益/延迟，统一混入语音输出。</p>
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
              <h2>系统整体回环</h2>
            </div>
            <Icon name="capture" size={17} />
          </div>
          <p className="section-copy">
            从默认输出设备回环读取系统混音，只计算峰值/RMS，不把采集音频直接送入语音输出。
          </p>

          <div className="capture-meter" aria-label={`回环峰值 ${Math.round(status.peak * 100)}%`}>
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
              {busy ? "处理中…" : status.running ? "停止系统采集" : "开始系统采集"}
            </button>
            <small>
              {!desktop
                ? "浏览器预览不打开 Windows 回环。"
                : status.running
                  ? "正在读取默认输出设备；独占模式或受保护内容可能读不到。"
                  : "系统整体回环可与应用采集同时运行。"}
            </small>
          </div>

          {error ? <p className="inline-error">{error}</p> : null}
        </section>

        <section className="panel capture-panel">
          <div className="panel-head">
            <div>
              <span className="card-index">02 / APPLICATION LOOPBACK</span>
              <h2>应用级采集</h2>
            </div>
            <span className="panel-meta">M3 / {appCaptures.length > 0 ? `${appCaptures.length} LIVE` : "IDLE"}</span>
          </div>
          <p className="section-copy">
            按进程树采集多个应用；可与系统整体回环同时运行，多个应用叠加到同一语音输出。
          </p>
          {capability?.available ? (
            <>
              <div className="app-add-row">
                <label className="app-picker">
                  <span>目标应用</span>
                  <select
                    value={appPid}
                    onChange={(event) => setAppPid(Number(event.target.value))}
                    disabled={!desktop || appBusy}
                  >
                    {outputApps.map((session) => (
                      <option key={session.pid} value={session.pid}>
                        {session.processName} · PID {session.pid}
                        {runningPids.has(session.pid) ? " · 已采集" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="app-gain">
                  <span>增益 {Math.round(appGain * 100)}%</span>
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
                  <span>延迟 {appDelay} ms</span>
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
                  <span>路由</span>
                  <select
                    value={appRoute}
                    onChange={(event) => setAppRoute(event.target.value as "main" | "voice" | "both")}
                    disabled={!desktop || appBusy}
                  >
                    <option value="voice">语音输出</option>
                    <option value="main">主输出</option>
                    <option value="both">双路</option>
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
                  添加应用
                </button>
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => void removeAll()}
                  disabled={!desktop || appBusy || appCaptures.length === 0}
                >
                  全部停止
                </button>
              </div>

              <div className="app-capture-list">
                {appCaptures.length === 0 ? (
                  <p className="session-empty">当前没有应用采集。</p>
                ) : (
                  appCaptures.map((capture) => (
                    <div className="app-capture-row" key={capture.pid}>
                      <span className={`session-state ${capture.running ? "is-active" : ""}`} />
                      <div className="app-capture-copy">
                        <strong>PID {capture.pid}</strong>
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
                        aria-label={`PID ${capture.pid} 路由`}
                      >
                        <option value="voice">语音</option>
                        <option value="main">主输出</option>
                        <option value="both">双路</option>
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
                        aria-label={`停止 PID ${capture.pid}`}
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
                  <dt>系统能力</dt>
                  <dd>不可用</dd>
                </div>
                <div>
                  <dt>最低要求</dt>
                  <dd>{capability?.minimum ?? "Windows 11 22H2（Build 22621）"}</dd>
                </div>
                <div>
                  <dt>当前系统</dt>
                  <dd>{capability?.current ?? data.os.label}</dd>
                </div>
                <div>
                  <dt>替代路径</dt>
                  <dd>{capability?.alternative ?? "系统整体回环"}</dd>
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
          <strong>采集边界</strong>
          <p>
            采集数据只在本机内存中混音，不落盘、不上传。系统整体回环与多应用采集可同时运行；每个应用有独立增益/延迟，静音/重采样共享。
          </p>
        </div>
      </div>

      <footer className="page-foot">
        <span>聆境 Auralis · M3 音频采集</span>
        <span>LOOPBACK / MULTI-APP / NO CLOUD</span>
      </footer>
    </div>
  );
}
