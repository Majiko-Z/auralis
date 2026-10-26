import { useCallback, useEffect, useState } from "react";
import type { BootstrapPayload, LoopbackStatus } from "../types";
import { getLoopbackStatus, isDesktopRuntime, startLoopback, stopLoopback } from "../api";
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

  const peak = Math.round(status.peak * 100);
  const rms = Math.round(status.rms * 100);

  return (
    <div className="page capture-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">M3 · AUDIO CAPTURE</span>
          <h1>应用采集</h1>
          <p>系统整体回环采集已接入电平监测；应用级采集尚未实现。</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">LOOPBACK / EXPERIMENTAL</span>
          <span className="status-stamp">
            <span className={`status-dot ${status.running ? "is-warm" : ""}`} />
            {desktop ? (status.running ? "CAPTURING" : "IDLE") : "PREVIEW"}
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
            从默认输出设备回环读取系统混音，当前只计算峰值/RMS 电平，不把采集音频送入语音输出。
          </p>

          <div className="capture-meter" aria-label={`回环峰值 ${peak}%`}>
            <span style={{ width: `${peak}%` }} />
            <i style={{ left: `${rms}%` }} />
          </div>
          <div className="capture-readout">
            <span>PEAK {peak}%</span>
            <span>RMS {rms}%</span>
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
              {busy ? "处理中…" : status.running ? "停止采集" : "开始采集"}
            </button>
            <small>
              {!desktop
                ? "浏览器预览不打开 Windows 回环。"
                : status.running
                  ? "正在读取默认输出设备；独占模式或受保护内容可能读不到。"
                  : "启动后播放一段系统声音可看到电平变化。"}
            </small>
          </div>

          {error ? <p className="inline-error">{error}</p> : null}
        </section>

        <section className="panel capture-panel">
          <div className="panel-head">
            <div>
              <span className="card-index">02 / APPLICATION SESSIONS</span>
              <h2>应用级采集</h2>
            </div>
            <span className="panel-meta">M3 / PENDING</span>
          </div>
          <p className="section-copy">
            按进程树采集单个应用需要 Windows 11 22H2+ 的进程回环接口；当前只做能力门控，不提供选择器。
          </p>
          <dl className="capture-facts">
            <div>
              <dt>系统能力</dt>
              <dd>{capability?.available ? "可用" : "不可用"}</dd>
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
          {!capability?.available && capability?.reason ? (
            <p className="panel-note">{capability.reason}</p>
          ) : null}
          <p className="panel-note">
            未实现前不会显示“按应用采集”开关，避免把系统回环误称为应用采集。
          </p>
        </section>
      </div>

      <div className="notice-banner is-quiet">
        <Icon name="shield" size={16} />
        <div>
          <strong>采集边界</strong>
          <p>
            回环采集只在本机内存中计算电平，不落盘、不上传。当前尚未接入路由矩阵，不能把采集内容发送到语音输出。
          </p>
        </div>
      </div>

      <footer className="page-foot">
        <span>聆境 Auralis · M3 音频采集</span>
        <span>LOOPBACK METER ONLY / NO ROUTING YET</span>
      </footer>
    </div>
  );
}
