import { getLanguage, setLanguage, t, type Language } from "../lib/i18n";
import { useEffect, useState } from "react";
import type { AudioDevicesView, AudioInfo, BootstrapPayload, ThemeMode, ThemeName, VoiceStatus } from "../types";
import type { GlobalHotkeyStatus } from "../hooks/useGlobalHotkeys";
import { DEFAULT_GLOBAL_SHORTCUTS, DEFAULT_TRANSPORT_SHORTCUTS, TRANSPORT_ACTION_LABELS, shortcutLabel } from "../lib/hotkeys";
import { ThemePicker } from "../components/ThemePicker";
import { CapabilityNotice } from "../components/CapabilityNotice";
import { Icon } from "../components/Icon";
import { formatBuild, formatUnixDate, joinDiagnostics, shortId } from "../lib/format";
import { configureVoice, exportDiagnostics, getAudioDevices, installVbCable, openUserGuide, openVbCablePage, setOnboardingSeen, setOutputDevice, setSoundboardVoiceSend, setSystemVoiceDelay, setSystemVoiceMute, setSystemVoiceRoute, setSystemVoiceVolume, setUninstallKeepData, setAutostart } from "../api";

const HOTKEY_MODIFIERS = new Set(["Control", "Alt", "Shift", "Meta"]);

function hotkeyKeyName(key: string): string | null {
  if (/^[a-z]$/i.test(key)) return key.toUpperCase();
  if (/^[0-9]$/.test(key)) return key;
  if (/^F([1-9]|1[0-2])$/.test(key)) return key;
  if (key === " ") return "Space";
  if (key === "Enter" || key === "Tab") return key;
  return null;
}

function acceleratorFromKeyEvent(event: KeyboardEvent): string | null {
  const key = hotkeyKeyName(event.key);
  if (!key) return null;
  const modifiers: string[] = [];
  if (event.ctrlKey || event.metaKey) modifiers.push("CommandOrControl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (modifiers.length === 0 && !/^F/.test(key)) return null;
  return [...modifiers, key].join("+");
}

interface SettingsProps {
  data: BootstrapPayload;
  themeMode: ThemeMode;
  resolvedTheme: ThemeName;
  themeError: string | null;
  onThemeChange: (mode: ThemeMode) => void;
  hotkeyBindings: string[];
  transportHotkeyBindings: string[];
  hotkeyStatus: GlobalHotkeyStatus;
  globalHotkeysEnabled: boolean;
  onToggleGlobalHotkeys: (enabled: boolean) => void;
  hotkeySettingError: string | null;
  onHotkeyBindingsChange: (bindings: string[]) => Promise<void>;
  onTransportHotkeyBindingsChange: (bindings: string[]) => Promise<void>;
}

export function SettingsPage({
  data,
  themeMode,
  resolvedTheme,
  themeError,
  onThemeChange,
  hotkeyBindings,
  transportHotkeyBindings,
  hotkeyStatus,
  globalHotkeysEnabled,
  onToggleGlobalHotkeys,
  hotkeySettingError,
  onHotkeyBindingsChange,
  onTransportHotkeyBindingsChange,
}: SettingsProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [language, setLanguageState] = useState<Language>(getLanguage());
  const [keepData, setKeepData] = useState(data.uninstallKeepData);
  const [savingKeepData, setSavingKeepData] = useState(false);
  const [autostart, setAutostartValue] = useState(data.autostart);
  const [savingAutostart, setSavingAutostart] = useState(false);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);
  const [installingVbCable, setInstallingVbCable] = useState(false);
  const [vbCableNotice, setVbCableNotice] = useState<string | null>(null);
  const [recordingSlot, setRecordingSlot] = useState<number | null>(null);
  const [recordingTransport, setRecordingTransport] = useState<number | null>(null);
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioDevicesView>({ outputs: [], inputs: [] });
  const [audioInfo, setAudioInfo] = useState<AudioInfo>(data.audio);
  const [selectedOutput, setSelectedOutput] = useState(
    data.audio.available ? data.audio.deviceName : "",
  );
  const [savingDevice, setSavingDevice] = useState(false);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceStatus>(data.voice);
  const [voiceDevice, setVoiceDevice] = useState(data.voice.device ?? "");
  const [voiceVolume, setVoiceVolume] = useState(data.voice.volume);
  const [voiceDelay, setVoiceDelay] = useState(data.voice.delayMs);
  const [systemVolume, setSystemVolume] = useState(data.voice.systemVolume);
  const [systemDelay, setSystemDelay] = useState(data.voice.systemDelayMs);
  const [savingVoice, setSavingVoice] = useState(false);
  const browser = data.runtime === "browser";
  const virtualInputs = devices.inputs.filter((device) => device.isVirtual);
  const virtualOutputs = devices.outputs.filter((device) => device.isVirtual);
  const virtualInput = virtualInputs[0];
  const virtualOutput = virtualOutputs[0];
  const voiceDeviceIsVirtual =
    devices.outputs.find((device) => device.name === voice.device)?.isVirtual ?? false;
  const virtualMicReady =
    Boolean(voice.enabled && voice.audio.available) &&
    voiceDeviceIsVirtual &&
    Boolean(virtualInput);
  const hasVbCable = [...devices.outputs, ...devices.inputs].some((device) =>
    /VB-Audio Virtual Cable|^CABLE (Input|Output)/i.test(device.name),
  );

  useEffect(() => {
    if (browser) return;
    let active = true;
    setDevicesLoading(true);
    void getAudioDevices()
      .then((next) => {
        if (!active) return;
        setDevices(next);
        setSelectedOutput((current) =>
          current && next.outputs.some((device) => device.name === current)
            ? current
            : data.audio.available
              ? data.audio.deviceName
              : "",
        );
      })
      .catch((reason) => {
        if (active) setDeviceError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (active) setDevicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [browser, data.audio.available, data.audio.deviceName]);

  useEffect(() => {
    if (recordingSlot === null) return;
    function onKeyDown(event: KeyboardEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRecordingSlot(null);
        return;
      }
      if (HOTKEY_MODIFIERS.has(event.key)) return;
      const accelerator = acceleratorFromKeyEvent(event);
      if (!accelerator) {
        setHotkeyError(t("请按 Ctrl/Alt/Meta 或 F1–F12；可再加 Shift。"));
        return;
      }
      const next = hotkeyBindings.map((binding, index) =>
        index === recordingSlot ? accelerator : binding,
      );
      setHotkeyError(null);
      setRecordingSlot(null);
      void onHotkeyBindingsChange(next);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [hotkeyBindings, onHotkeyBindingsChange, recordingSlot]);

  useEffect(() => {
    if (recordingTransport === null) return;
    function onKeyDown(event: KeyboardEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRecordingTransport(null);
        return;
      }
      if (HOTKEY_MODIFIERS.has(event.key)) return;
      const accelerator = acceleratorFromKeyEvent(event);
      if (!accelerator) {
        setHotkeyError(t("请按 Ctrl/Alt/Meta 或 F1–F12；可再加 Shift。"));
        return;
      }
      const next = transportHotkeyBindings.map((binding, index) =>
        index === recordingTransport ? accelerator : binding,
      );
      setHotkeyError(null);
      setRecordingTransport(null);
      void onTransportHotkeyBindingsChange(next);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onTransportHotkeyBindingsChange, recordingTransport, transportHotkeyBindings]);

  function changeLanguage(next: Language) {
    if (next === language) return;
    setLanguage(next);
    setLanguageState(next);
    window.location.reload();
  }

  async function changeOutput(name: string) {
    setSelectedOutput(name);
    setSavingDevice(true);
    setDeviceError(null);
    try {
      const info = await setOutputDevice(name || null);
      setAudioInfo(info);
      if (!info.available) setDeviceError(info.error ?? t("输出设备不可用"));
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingDevice(false);
    }
  }

  async function changeVoice(
    enabled: boolean,
    device = voiceDevice,
    volume = voiceVolume,
    delay = voiceDelay,
  ) {
    setSavingVoice(true);
    setDeviceError(null);
    try {
      const status = await configureVoice(enabled, device || null, volume, delay);
      setVoice(status);
      setVoiceDevice(status.device ?? "");
      setVoiceVolume(status.volume);
      setVoiceDelay(status.delayMs);
      setSystemVolume(status.systemVolume);
      setSystemDelay(status.systemDelayMs);
      if (enabled && !status.audio.available) {
        setDeviceError(status.audio.error ?? t("语音输出不可用"));
      }
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingVoice(false);
    }
  }

  async function installVirtualCable() {
    setInstallingVbCable(true);
    setVbCableNotice(null);
    setDeviceError(null);
    try {
      const message = await installVbCable();
      setVbCableNotice(message);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setInstallingVbCable(false);
    }
  }

  async function openGuide() {
    setDeviceError(null);
    try {
      await openUserGuide();
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function exportDiagnosticsFile() {
    setExportingDiagnostics(true);
    setDeviceError(null);
    try {
      await exportDiagnostics();
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setExportingDiagnostics(false);
    }
  }

  async function changeAutostart(next: boolean) {
    setSavingAutostart(true);
    setDeviceError(null);
    try {
      setAutostartValue(await setAutostart(next));
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingAutostart(false);
    }
  }

  async function changeKeepData(next: boolean) {
    setSavingKeepData(true);
    try {
      await setUninstallKeepData(next);
      setKeepData(next);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingKeepData(false);
    }
  }

  async function restartOnboarding() {
    setDeviceError(null);
    try {
      await setOnboardingSeen(false);
      window.location.reload();
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function changeSystemRoute(enabled: boolean) {
    setSavingVoice(true);
    setDeviceError(null);
    try {
      const status = await setSystemVoiceRoute(enabled);
      setVoice(status);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingVoice(false);
    }
  }

  async function changeSystemVolume(volume: number) {
    setSavingVoice(true);
    setDeviceError(null);
    try {
      const status = await setSystemVoiceVolume(volume);
      setVoice(status);
      setSystemVolume(status.systemVolume);
      setSystemDelay(status.systemDelayMs);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingVoice(false);
    }
  }

  async function changeSystemDelay(delayMs: number) {
    setSavingVoice(true);
    setDeviceError(null);
    try {
      const status = await setSystemVoiceDelay(delayMs);
      setVoice(status);
      setSystemDelay(status.systemDelayMs);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingVoice(false);
    }
  }

  async function changeSystemMute(muted: boolean) {
    setSavingVoice(true);
    setDeviceError(null);
    try {
      const status = await setSystemVoiceMute(muted);
      setVoice(status);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingVoice(false);
    }
  }

  async function changeSoundboardSend(enabled: boolean) {
    setSavingVoice(true);
    setDeviceError(null);
    try {
      const status = await setSoundboardVoiceSend(enabled);
      setVoice(status);
    } catch (reason) {
      setDeviceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingVoice(false);
    }
  }

  async function copyDiagnostics() {
    const payload = {
      appVersion: data.appVersion,
      buildProfile: data.buildProfile,
      runtime: data.runtime,
      os: data.os,
      capabilities: data.capabilities,
      paths: data.paths,
      installMeta: {
        ...data.installMeta,
        installId: shortId(data.installMeta.installId, 16),
      },
      storageReady: data.storageReady,
      warnings: data.warnings,
    };
    try {
      const text = joinDiagnostics(payload);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      }
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2200);
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className="page settings-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">SETTINGS / LOCAL CONTROL</span>
          <h1>{t("设置")}</h1>
          <p>{t("主题、音频设备、兼容性、数据位置与版本信息集中在这里。")}</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">v{data.appVersion}</span>
          <span className="status-stamp">
            <span className="status-dot" />
            LOCAL ONLY
          </span>
        </div>
      </header>

      {!data.storageReady && data.storageError ? (
        <div className="notice-banner" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>{t("设置存储需要处理")}</strong>
            <p>{data.storageError} {t("主题仍会在当前会话与浏览器存储中生效。")}</p>
          </div>
        </div>
      ) : null}

      <section className="panel settings-section">
        <div className="panel-head">
          <div>
            <span className="card-index">01 / APPEARANCE</span>
            <h2>{t("界面主题")}</h2>
          </div>
          <span className="panel-meta">INSTANT / PERSISTENT</span>
        </div>
        <p className="panel-copy">
          {t("选择白底黑字或黑底白字，或跟随 Windows 系统外观。桌面端会写入本地 SQLite 设置； 主题切换不重启应用。")}
        </p>
        <ThemePicker mode={themeMode} resolved={resolvedTheme} onChange={onThemeChange} />
        {themeError ? <p className="inline-error">{themeError}</p> : null}
        <div className="language-picker" role="group" aria-label={t("界面语言")}>
          <span className="tiny-label">{t("界面语言")}</span>
          <div className="filter-chips">
            <button
              type="button"
              className={language === "zh-CN" ? "is-active" : ""}
              aria-pressed={language === "zh-CN"}
              onClick={() => changeLanguage("zh-CN")}
            >
              {t("简体中文")}
            </button>
            <button
              type="button"
              className={language === "en" ? "is-active" : ""}
              aria-pressed={language === "en"}
              onClick={() => changeLanguage("en")}
            >
              English
            </button>
          </div>
        </div>
      </section>

      <section className="panel settings-section settings-audio">
        <div className="panel-head">
          <div>
            <span className="card-index">02 / AUDIO DEVICES</span>
            <h2>{t("音频设备")}</h2>
          </div>
          <Icon name="volume" size={18} />
        </div>
        <p className="panel-copy">
          {t("主输出可跟随 Windows 默认设备，或固定到某个扬声器/虚拟音频线。设备变化时音频线程会重建。")}
        </p>
        <div className="audio-device-grid">
          <label className="device-field">
            <span>{t("主输出")}</span>
            <select
              value={selectedOutput}
              onChange={(event) => void changeOutput(event.target.value)}
              disabled={browser || savingDevice}
              aria-label={t("主输出设备")}
            >
              <option value="">{t("跟随系统默认")}</option>
              {devices.outputs.map((device) => (
                <option key={device.name} value={device.name}>
                  {device.name}
                  {device.isVirtual ? t(" · 虚拟") : ""}
                  {device.isDefault ? t(" · 默认") : ""}
                </option>
              ))}
            </select>
            <small>
              {t("当前：")}{audioInfo.available ? audioInfo.deviceName : t("不可用")}
              {audioInfo.available ? ` · ${audioInfo.sampleRate / 1000} kHz` : ""}
            </small>
          </label>
          <div className="device-field">
            <span>{t("输入设备")}</span>
            <div className="device-chip-list">
              {devicesLoading ? (
                <small>{t("正在枚举设备…")}</small>
              ) : devices.inputs.length === 0 ? (
                <small>{browser ? t("浏览器预览不枚举设备") : t("未检测到输入设备")}</small>
              ) : (
                devices.inputs.map((device) => (
                  <span key={device.name} className={`device-chip ${device.isVirtual ? "is-virtual" : ""}`}>
                    {device.name}
                    {device.isVirtual ? t(" · 虚拟") : ""}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
        <div className="voice-output">
          <div className="voice-output-head">
            <div>
              <span className="tiny-label">SECOND OUTPUT / ROUTING</span>
              <strong>{t("语音输出")}</strong>
              <small>{t("同一混音并行送到第二个设备；独立音量，不修改主输出。")}</small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={voice.enabled}
              aria-label={t("启用语音输出")}
              className={`switch ${voice.enabled ? "is-on" : ""}`}
              disabled={browser || savingVoice}
              onClick={() => void changeVoice(!voice.enabled)}
            >
              <span />
            </button>
          </div>
          <div className="voice-output-controls">
            <label>
              <span>{t("语音设备")}</span>
              <select
                value={voiceDevice}
                onChange={(event) => {
                  setVoiceDevice(event.target.value);
                  void changeVoice(voice.enabled, event.target.value, voiceVolume);
                }}
                disabled={browser || savingVoice}
              >
                <option value="">{t("跟随系统默认")}</option>
                {devices.outputs.map((device) => (
                  <option key={device.name} value={device.name}>
                    {device.name}
                    {device.isVirtual ? t(" · 虚拟") : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("语音音量")} {Math.round(voiceVolume * 100)}%</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={voiceVolume}
                onChange={(event) => setVoiceVolume(Number(event.target.value))}
                onPointerUp={() => void changeVoice(voice.enabled, voiceDevice, voiceVolume)}
                onKeyUp={() => void changeVoice(voice.enabled, voiceDevice, voiceVolume)}
                disabled={browser || savingVoice}
              />
            </label>
            <label>
              <span>{t("延迟补偿")} {Math.round(voiceDelay)} ms</span>
              <input
                type="range"
                min="0"
                max="500"
                step="10"
                value={voiceDelay}
                onChange={(event) => setVoiceDelay(Number(event.target.value))}
                onPointerUp={() => void changeVoice(voice.enabled, voiceDevice, voiceVolume, voiceDelay)}
                onKeyUp={() => void changeVoice(voice.enabled, voiceDevice, voiceVolume, voiceDelay)}
                disabled={browser || savingVoice}
              />
            </label>
          </div>
          <div className="voice-route-row">
            <div>
              <span className="tiny-label">SOURCE ROUTE</span>
              <strong>{t("音效播放 → 语音输出")}</strong>
              <small>{t("关闭时音效仍从主输出播放，只是不再发送到语音设备。")}</small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={voice.soundboardSend}
              aria-label={t("音效播放发送到语音输出")}
              className={`switch ${voice.soundboardSend ? "is-on" : ""}`}
              disabled={browser || savingVoice}
              onClick={() => void changeSoundboardSend(!voice.soundboardSend)}
            >
              <span />
            </button>
          </div>
          <div className="voice-route-row">
            <div>
              <span className="tiny-label">SYSTEM SOURCE</span>
              <strong>{t("系统声音 → 语音输出")}</strong>
              <small>
                {t("从默认输出设备回环采集系统混音，送到语音设备；需要固定语音设备，不能跟随系统默认。")}
              </small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={voice.systemRoute}
              aria-label={t("系统声音发送到语音输出")}
              className={`switch ${voice.systemRoute ? "is-on" : ""}`}
              disabled={browser || savingVoice || !voice.enabled || !voice.device}
              onClick={() => void changeSystemRoute(!voice.systemRoute)}
            >
              <span />
            </button>
          </div>
          <label className="voice-system-gain">
            <span>{t("系统声音音量")} {Math.round(systemVolume * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={systemVolume}
              onChange={(event) => setSystemVolume(Number(event.target.value))}
              onPointerUp={() => void changeSystemVolume(systemVolume)}
              onKeyUp={() => void changeSystemVolume(systemVolume)}
              disabled={browser || savingVoice || !voice.enabled}
            />
            <button
              type="button"
              role="switch"
              aria-checked={voice.systemMuted}
              aria-label={t("静音系统声音")}
              className={`switch ${voice.systemMuted ? "" : "is-on"}`}
              disabled={browser || savingVoice || !voice.enabled}
              onClick={() => void changeSystemMute(!voice.systemMuted)}
            >
              <span />
            </button>
          </label>
          <label className="voice-system-gain">
            <span>{t("系统声音延迟")} {Math.round(systemDelay)} ms</span>
            <input
              type="range"
              min="0"
              max="500"
              step="10"
              value={systemDelay}
              onChange={(event) => setSystemDelay(Number(event.target.value))}
              onPointerUp={() => void changeSystemDelay(systemDelay)}
              onKeyUp={() => void changeSystemDelay(systemDelay)}
              disabled={browser || savingVoice || !voice.enabled}
            />
          </label>
          <p className="panel-note">
            {voice.systemRoute
              ? t("系统声音正在送入语音输出；回环采集已自动启动。")
              : t("系统声音路由关闭时，回环采集只做电平监测。")}
          </p>
          <p className="panel-note">
            {voice.enabled
              ? voice.audio.available
                ? t("已启用：{0} · {1} kHz", [voice.audio.deviceName, voice.audio.sampleRate / 1000])
                : t("语音输出不可用：{0}", [voice.audio.error ?? "未知错误"])
              : t("未启用。启用后同一音效会同时送到主输出与语音输出。")}
          </p>
        </div>
        <div className={`virtual-cable-status ${virtualMicReady ? "is-found" : virtualInputs.length + virtualOutputs.length > 0 ? "is-found" : ""}`}>
          <Icon name="shield" size={15} />
          <div>
            <strong>
              {devicesLoading
                ? t("正在检测虚拟音频线…")
                : virtualMicReady
                  ? t("虚拟麦克风链路已就绪")
                  : virtualInputs.length + virtualOutputs.length > 0
                    ? t("检测到 {0} 个虚拟音频设备", [virtualInputs.length + virtualOutputs.length])
                    : t("未检测到虚拟音频线")}
            </strong>
            <span>
              {devicesLoading
                ? t("枚举 Windows 输出与输入设备。")
                : virtualMicReady
                  ? t("在 Discord/游戏/会议中选择“{0}”作为麦克风；语音输出正在送往“{1}”。", [virtualInput?.name, voice.device])
                  : virtualOutput && virtualInput
                    ? t("把语音输出设为“{0}”，再到应用里选择“{1}”作为麦克风。", [virtualOutput.name, virtualInput.name])
                    : hasVbCable
                      ? t("检测到 VB-CABLE，但语音链路还未就绪。请把语音输出设为 CABLE Input，并在目标应用选择 CABLE Output。")
                      : t("安装官方 VB-CABLE 后，Auralis 的语音输出就能作为目标应用的麦克风输入。")}
            </span>
            <div className="vb-cable-actions">
              {!hasVbCable ? (
                <button
                  type="button"
                  className="button button-primary vb-cable-install"
                  onClick={() => void installVirtualCable()}
                  disabled={browser || installingVbCable}
                >
                  <Icon name="download" size={13} />
                  {installingVbCable ? t("正在启动安装…") : t("安装 VB-CABLE")}
                </button>
              ) : (
                <span className="vb-cable-installed">
                  <Icon name="check" size={12} /> {t("已安装")}
                </span>
              )}
              <button
                type="button"
                className="vb-cable-link"
                onClick={() => void openVbCablePage().catch((reason) => setDeviceError(reason instanceof Error ? reason.message : String(reason)))}
                disabled={browser}
              >
                {t("官方页面 / 捐赠")}
              </button>
            </div>
            <span className="vb-cable-attribution">
              {t("VB-CABLE by VB-Audio · Donationware · vb-cable.com · 安装需要管理员权限并重启")}
            </span>
            {vbCableNotice ? (
              <span className="vb-cable-notice" role="status">{vbCableNotice}</span>
            ) : null}
          </div>
        </div>
        {deviceError ? <p className="inline-error">{deviceError}</p> : null}
      </section>

      <section className="panel hotkey-panel">
        <div className="panel-head">
          <div>
            <span className="card-index">02.5 / GLOBAL HOTKEYS</span>
            <h2>{t("全局快捷键")}</h2>
          </div>
          <div className="hotkey-head-actions">
            <button
              type="button"
              className="button button-ghost"
              onClick={() => {
                void onHotkeyBindingsChange([...DEFAULT_GLOBAL_SHORTCUTS]);
                void onTransportHotkeyBindingsChange([...DEFAULT_TRANSPORT_SHORTCUTS]);
              }}
              disabled={browser}
            >
              {t("恢复默认")}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={globalHotkeysEnabled}
              aria-label={t("启用全局快捷键")}
              className={`switch ${globalHotkeysEnabled ? "is-on" : ""}`}
              onClick={() => onToggleGlobalHotkeys(!globalHotkeysEnabled)}
              disabled={browser}
            >
              <span />
            </button>
          </div>
        </div>
        <p className="panel-note">
          {t("给每个音效槽位和音乐库播放队列设置全局快捷键。窗口最小化或失去焦点后仍可触发；关闭窗口/Alt+F4 会退出程序。")}
        </p>
        <div className="hotkey-grid">
          {data.soundboard.slots.map((pad, index) => {
            const binding = hotkeyBindings[index] ?? "";
            const recording = recordingSlot === index;
            return (
              <div className={`hotkey-row ${recording ? "is-recording" : ""}`} key={pad.slot}>
                <span className="hotkey-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="hotkey-title" title={pad.sound?.title ?? t("空槽位")}>
                  {pad.sound?.title ?? t("空槽位")}
                </span>
                <code className="hotkey-value">
                  {recording ? t("按下组合键…") : binding ? shortcutLabel(binding) : t("未设置")}
                </code>
                <button
                  type="button"
                  className="button button-ghost hotkey-record"
                  onClick={() => {
                    setRecordingTransport(null);
                    setRecordingSlot(recording ? null : index);
                  }}
                  disabled={browser}
                >
                  {recording ? t("取消") : t("录制")}
                </button>
                <button
                  type="button"
                  className="hotkey-clear"
                  aria-label={t("清除槽位 {0} 的全局快捷键", [index + 1])}
                  title={t("清除快捷键")}
                  onClick={() => {
                    setHotkeyError(null);
                    void onHotkeyBindingsChange(
                      hotkeyBindings.map((value, slot) => (slot === index ? "" : value)),
                    );
                  }}
                  disabled={browser || !binding}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="hotkey-grid transport-hotkeys">
          {transportHotkeyBindings.map((binding, index) => {
            const recording = recordingTransport === index;
            return (
              <div className={`hotkey-row ${recording ? "is-recording" : ""}`} key={`transport-${index}`}>
                <span className="hotkey-index">♪</span>
                <span className="hotkey-title">{TRANSPORT_ACTION_LABELS[index] ?? t("播放控制 {0}", [index + 1])}</span>
                <code className="hotkey-value">
                  {recording ? t("按下组合键…") : binding ? shortcutLabel(binding) : t("未设置")}
                </code>
                <button
                  type="button"
                  className="button button-ghost hotkey-record"
                  onClick={() => {
                    setRecordingSlot(null);
                    setRecordingTransport(recording ? null : index);
                  }}
                  disabled={browser}
                >
                  {recording ? t("取消") : t("录制")}
                </button>
                <button
                  type="button"
                  className="hotkey-clear"
                  aria-label={t("清除{0}快捷键", [TRANSPORT_ACTION_LABELS[index] ?? "播放控制"])}
                  title={t("清除快捷键")}
                  onClick={() => {
                    setHotkeyError(null);
                    void onTransportHotkeyBindingsChange(
                      transportHotkeyBindings.map((value, action) =>
                        action === index ? "" : value,
                      ),
                    );
                  }}
                  disabled={browser || !binding}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            );
          })}
        </div>
        <p className="panel-note">{t("播放控制快捷键作用于音乐库“播放全部”的全局队列，可在任意页面使用。")}</p>
        <div className="hotkey-status" role="status" aria-live="polite">
          <span className={`live-dot ${hotkeyStatus.registered > 0 ? "is-active" : ""}`} />
          {browser
            ? t("浏览器预览不注册全局快捷键")
            : !globalHotkeysEnabled
              ? t("全局快捷键已关闭")
              : hotkeyStatus.loading
                ? t("正在注册快捷键…")
                : t("已注册 {0}/{1}", [hotkeyStatus.registered, hotkeyStatus.total])}
        </div>
        {hotkeyError ? <p className="inline-error">{hotkeyError}</p> : null}
        {hotkeySettingError ? <p className="inline-error">{hotkeySettingError}</p> : null}
        {hotkeyStatus.enabled && hotkeyStatus.errors.length > 0 ? (
          <div className="hotkey-errors">
            {hotkeyStatus.errors.slice(0, 4).map((error, index) => (
              <p key={`${index}-${error}`}>{error}</p>
            ))}
            {hotkeyStatus.errors.length > 4 ? (
              <p>{t("另有")} {hotkeyStatus.errors.length - 4} {t("项注册失败。")}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="card-index">03 / COMPATIBILITY</span>
              <h2>{t("Windows 兼容性")}</h2>
            </div>
            <Icon name="shield" size={18} />
          </div>
          <div className="settings-os">
            <span className="tiny-label">DETECTED</span>
            <strong>{data.os.label}</strong>
            <span className="settings-os-note">
              {browser
                ? t("浏览器预览不执行系统兼容性判断")
                : data.os.supported
                  ? t("核心功能在支持范围内")
                  : t("低于当前版本的最低支持要求")}
            </span>
            <span className="settings-os-note">
              {t("音频输出：")}{audioInfo.available ? audioInfo.deviceName : t("当前不可用")}
            </span>
          </div>
          <div className="settings-capabilities">
            {data.capabilities.map((gate) => (
              <CapabilityNotice gate={gate} key={gate.id} />
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="card-index">04 / INSTALL</span>
              <h2>{t("安装与卸载")}</h2>
            </div>
            <Icon name="download" size={18} />
          </div>
          <dl className="settings-list">
            <div>
              <dt>{t("安装包格式")}</dt>
              <dd>MSI · NSIS</dd>
            </div>
            <div>
              <dt>{t("安装模式")}</dt>
              <dd>{t("NSIS / MSI 当前用户 · 不安装驱动或服务")}</dd>
            </div>
            <div>
              <dt>{t("卸载行为")}</dt>
              <dd>
                {keepData
                  ? t("保留音乐库、分区、标签与设置；清理缓存/日志")
                  : t("删除应用数据；仅保留一个 uninstall-meta.json")}
              </dd>
            </div>
            <div>
              <dt>{t("卸载时保留数据")}</dt>
              <dd>
                <button
                  type="button"
                  role="switch"
                  aria-checked={keepData}
                  aria-label={t("卸载时保留音乐库与设置")}
                  className={`switch ${keepData ? "is-on" : ""}`}
                  disabled={browser || savingKeepData}
                  onClick={() => void changeKeepData(!keepData)}
                >
                  <span />
                </button>
                <span className="settings-os-note">
                  {browser ? t("浏览器预览不写入卸载偏好") : t("默认关闭；开启后重装可继承音乐库与设置")}
                </span>
              </dd>
            </div>
            <div>
              <dt>{t("重复安装")}</dt>
              <dd>{t("同一用户安装目录与卸载项，不叠加系统级服务")}</dd>
            </div>
            <div>
              <dt>{t("首次安装")}</dt>
              <dd>{browser ? t("浏览器预览不写入安装元信息") : formatUnixDate(data.installMeta.firstInstalledAtUnix)}</dd>
            </div>
          </dl>
          <p className="panel-note">
            {t("卸载清理由安装器在移除程序文件前调用本应用的")}
            <code>--uninstall-cleanup</code>{t("命令完成。用户媒体文件不会被删除或移动。")}
          </p>
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="card-index">04.5 / STARTUP</span>
              <h2>{t("启动与后台")}</h2>
            </div>
            <Icon name="refresh" size={18} />
          </div>
          <dl className="settings-list">
            <div>
              <dt>{t("开机启动")}</dt>
              <dd>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autostart}
                  aria-label={t("开机启动并最小化到托盘")}
                  className={`switch ${autostart ? "is-on" : ""}`}
                  disabled={browser || savingAutostart}
                  onClick={() => void changeAutostart(!autostart)}
                >
                  <span />
                </button>
                <span className="settings-os-note">
                  {browser
                    ? t("浏览器预览不写入 Windows 启动项")
                    : t("登录 Windows 后自动启动，并隐藏到托盘；关闭窗口仍会退出")}
                </span>
              </dd>
            </div>
            <div>
              <dt>{t("后台播放")}</dt>
              <dd>{t("最小化窗口后音频继续，全局快捷键继续生效；托盘图标可恢复主窗口。")}</dd>
            </div>
          </dl>
          <p className="panel-note">
            {t("开机启动使用当前用户的")} <code>HKCU\Software\Microsoft\Windows\CurrentVersion\Run</code>
            {t("项，不需要管理员权限。升级/移动程序路径后，重新打开此开关即可修正启动路径。")}
          </p>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="card-index">05 / DATA</span>
            <h2>{t("本地数据")}</h2>
          </div>
          <span className="panel-meta">NO CLOUD</span>
        </div>
        <div className="path-list">
          <div>
            <span className="tiny-label">DATA ROOT</span>
            <code>{data.paths.dataRoot}</code>
          </div>
          <div>
            <span className="tiny-label">DATABASE</span>
            <code>{data.paths.database}</code>
          </div>
          <div>
            <span className="tiny-label">UNINSTALL META</span>
            <code>{data.paths.uninstallMeta}</code>
          </div>
          <div>
            <span className="tiny-label">INSTALL ID</span>
            <code>{data.installMeta.installId}</code>
          </div>
        </div>
        <p className="panel-note">
          {t("原始音视频文件只以路径引用，Auralis 不会把它们复制到应用数据目录。卸载后不会留下媒体副本或缓存。")}
        </p>
      </section>

      <section className="panel version-panel">
        <div className="panel-head">
          <div>
            <span className="card-index">05 / VERSION</span>
            <h2>{t("版本与诊断")}</h2>
          </div>
          <span className="version-orbit">v{data.appVersion}</span>
        </div>
        <div className="version-grid">
          <div>
            <span className="tiny-label">APP VERSION</span>
            <strong className="mono">{data.appVersion}</strong>
          </div>
          <div>
            <span className="tiny-label">BUILD PROFILE</span>
            <strong className="mono">{formatBuild(data.buildProfile)}</strong>
          </div>
          <div>
            <span className="tiny-label">SCHEMA</span>
            <strong className="mono">{data.schemaVersion ? `v${data.schemaVersion} · SQLite` : "—"}</strong>
          </div>
          <div>
            <span className="tiny-label">UNINSTALL META</span>
            <strong className="mono">1 FILE</strong>
          </div>
        </div>
        <div className="version-actions">
          <button type="button" className="button button-primary" onClick={copyDiagnostics}>
            <Icon name="copy" size={15} />
            {copyState === "copied" ? t("已复制") : t("复制诊断信息")}
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => void openGuide()}
            disabled={browser}
          >
            <Icon name="info" size={15} />
            {t("打开新手指南")}
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => void exportDiagnosticsFile()}
            disabled={browser || exportingDiagnostics}
          >
            <Icon name="download" size={15} />
            {exportingDiagnostics ? t("导出中…") : t("导出诊断包")}
          </button>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => void restartOnboarding()}
            disabled={browser}
          >
            <Icon name="info" size={14} />
            {t("重看首启引导")}
          </button>
          <span className="copy-status" role="status" aria-live="polite">
            {copyState === "failed"
              ? t("复制失败，请检查系统剪贴板权限。")
              : copyState === "copied"
                ? t("诊断信息已复制，不含音频内容。")
                : t("包含版本、系统、能力与路径，不含音频内容。")}
          </span>
        </div>
      </section>

      <footer className="page-foot">
        <span>{t("聆境 Auralis · 本地优先")}</span>
        <span>SEMVER {data.appVersion} / SCHEMA {data.schemaVersion ?? "—"} / WINDOWS 10–11</span>
      </footer>
    </div>
  );
}


