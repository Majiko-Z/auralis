import { t } from "../lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ActiveVoice, AudioDevicesView, BootstrapPayload, PadView, PlaybackState, SoundboardView, SoundView } from "../types";
import {
  clearSlot,
  getAudioDevices,
  getPlaybackState,
  getSoundboard,
  importAudio,
  isDesktopRuntime,
  pauseSound,
  pickAudioFiles,
  playSound,
  reconnectAudio,
  resumeSound,
  seekSound,
  setMasterVolume,
  setOutputDevice,
  stopAll,
  stopSound,
} from "../api";
import { Icon } from "../components/Icon";
import { useAnnounce } from "../lib/announcer";
import { playbackQueue } from "../lib/playbackQueue";
import type { GlobalHotkeyStatus } from "../hooks/useGlobalHotkeys";
import { PAD_KEYS } from "../lib/hotkeys";

interface SoundboardProps {
  data: BootstrapPayload;
  globalHotkeysEnabled: boolean;
  globalHotkeyStatus: GlobalHotkeyStatus;
  onToggleGlobalHotkeys: (enabled: boolean) => void;
  globalHotkeySettingError: string | null;
}

function emptyPlayback(volume: number, audio: BootstrapPayload["audio"]): PlaybackState {
  return { audioAvailable: audio.available, masterVolume: volume, voices: [], audio };
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function formatRate(rate: number): string {
  if (!rate) return "—";
  return `${(rate / 1000).toFixed(1)} kHz`;
}

function formatChannels(channels: number): string {
  if (!channels) return "—";
  return channels === 1 ? t("单声道") : channels === 2 ? t("立体声") : t("{0} 声道", [channels]);
}

function activeMap(voices: ActiveVoice[]): Map<string, ActiveVoice> {
  const result = new Map<string, ActiveVoice>();
  for (const voice of voices) {
    const current = result.get(voice.soundId);
    const ratio = voice.durationSeconds > 0 ? voice.positionSeconds / voice.durationSeconds : 0;
    const currentRatio = current && current.durationSeconds > 0
      ? current.positionSeconds / current.durationSeconds
      : -1;
    if (!current || ratio > currentRatio) result.set(voice.soundId, voice);
  }
  return result;
}

export function SoundboardPage({
  data,
  globalHotkeysEnabled,
  globalHotkeyStatus,
  onToggleGlobalHotkeys,
  globalHotkeySettingError,
}: SoundboardProps) {
  const desktop = isDesktopRuntime();
  const [board, setBoard] = useState<SoundboardView>(data.soundboard);
  const [playback, setPlayback] = useState<PlaybackState>(
    emptyPlayback(data.masterVolume, data.audio),
  );
  const [reconnecting, setReconnecting] = useState(false);
  const [volume, setVolume] = useState(Math.round(data.masterVolume * 100));
  const volumeTouched = useRef(false);
  const [busy, setBusy] = useState(false);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioDevicesView>({ outputs: [], inputs: [] });
  const [selectedOutput, setSelectedOutput] = useState(data.audio.deviceName);
  const [savingOutput, setSavingOutput] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [autoNext, setAutoNext] = useState(false);
  const endedRef = useRef(false);
  const advancingRef = useRef(false);
  const announce = useAnnounce();

  useEffect(() => {
    if (message) announce(message);
  }, [announce, message]);

  const active = useMemo(() => activeMap(playback.voices), [playback.voices]);
  const activeCount = playback.voices.length;
  const currentSound = useMemo(
    () => board.slots.map((pad) => pad.sound).find((sound) => sound?.id === currentId) ?? null,
    [board.slots, currentId],
  );
  const queue = useMemo(
    () => board.slots.map((pad) => pad.sound).filter((sound): sound is SoundView => Boolean(sound)),
    [board.slots],
  );
  const currentVoice = currentId ? active.get(currentId) : undefined;
  const latestVoiceId = playback.voices.length > 0
    ? playback.voices[playback.voices.length - 1]?.soundId ?? null
    : null;
  const currentPosition = currentVoice?.positionSeconds ?? 0;
  const currentDuration = currentVoice?.durationSeconds ?? (currentSound?.durationMs ?? 0) / 1000;
  const canImport = desktop && data.storageReady && !busy;

  useEffect(() => {
    if (!desktop) return;
    let mounted = true;
    void getAudioDevices()
      .then((next) => {
        if (mounted) setDevices(next);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
    let mounted = true;
    void getSoundboard()
      .then((next) => {
        if (mounted) setBoard(next);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
    let mounted = true;
    const poll = async () => {
      try {
        const next = await getPlaybackState();
        if (mounted) setPlayback(next);
      } catch {
        // A transient poll failure must not tear down the soundboard UI.
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 150);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop || volumeTouched.current) return;
    const next = Math.round(playback.masterVolume * 100);
    setVolume((current) => (current === next ? current : next));
  }, [desktop, playback.masterVolume]);

  useEffect(() => {
    if (!desktop || !volumeTouched.current) return;
    const timer = window.setTimeout(() => {
      void setMasterVolume(volume / 100)
        .then(setPlayback)
        .catch(() => undefined);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [desktop, volume]);

  async function changeOutput(name: string) {
    setSelectedOutput(name);
    setSavingOutput(true);
    setMessage(null);
    try {
      const info = await setOutputDevice(name || null);
      setPlayback((current) => ({ ...current, audio: info, audioAvailable: info.available }));
      setMessage(info.available ? t("已切换输出：{0}", [info.deviceName]) : info.error ?? t("输出设备不可用"));
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingOutput(false);
    }
  }

  const handleImport = useCallback(async () => {
    if (!canImport) {
      setMessage(
        !desktop
          ? t("浏览器预览不打开音频设备，请在桌面应用中导入。")
          : !data.storageReady
            ? data.storageError ?? t("音乐库存储不可用。")
            : t("正在处理上一个操作，请稍候。"),
      );
      return;
    }
    setBusy(true);
    setMessage(null);
    setErrors([]);
    try {
      const paths = await pickAudioFiles();
      if (paths.length === 0) return;
      setMessage(t("正在解码音频…"));
      const result = await importAudio(paths);
      setBoard(result.board);
      setErrors(result.errors);
      if (result.imported > 0) {
        const suffix = result.unassigned > 0
          ? t("，{0} 个已入库但槽位已满", [result.unassigned])
          : "";
        setMessage(t("已导入 {0} 个音频{1}。", [result.imported, suffix]));
      } else {
        setMessage(t("没有导入新的音频。"));
      }
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }, [canImport, desktop, data.storageError, data.storageReady]);

  const handlePlay = useCallback(
    async (sound: SoundView) => {
      if (!desktop || sound.missing) return;
      if (preparingId === sound.id) return;
      setPreparingId(sound.id);
      setMessage(null);
      try {
        const next = await playSound(sound.id);
        setPlayback(next);
        setCurrentId(sound.id);
        endedRef.current = false;
        announce(t("正在播放 {0}", [sound.title]));
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : String(reason));
      } finally {
        setPreparingId((current) => (current === sound.id ? null : current));
      }
    },
    [desktop, preparingId],
  );

  const handleReconnect = useCallback(async () => {
    if (!desktop) return;
    setReconnecting(true);
    try {
      const info = await reconnectAudio();
      setPlayback((current) => ({ ...current, audio: info, audioAvailable: info.available }));
      setMessage(info.available ? t("已重新检测输出设备。") : info.error ?? t("仍未找到输出设备。"));
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setReconnecting(false);
    }
  }, [desktop]);

  const handleStopAll = useCallback(async () => {
    if (!desktop) return;
    try {
      await playbackQueue.stop(true);
      setPlayback(await stopAll());
      setCurrentId(null);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [desktop]);

  const handleClear = useCallback(
    async (pad: PadView) => {
      if (!desktop || !pad.sound) return;
      try {
        if (active.has(pad.sound.id)) {
          await stopSound(pad.sound.id);
        }
        if (currentId === pad.sound.id) setCurrentId(null);
        setBoard(await clearSlot(pad.slot));
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : String(reason));
      }
    },
    [active, currentId, desktop],
  );

  const handleAdvance = useCallback(
    async (delta: number) => {
      if (!desktop || queue.length === 0 || advancingRef.current) return;
      advancingRef.current = true;
      try {
        const index = currentId ? queue.findIndex((sound) => sound.id === currentId) : -1;
        const nextIndex = index < 0 ? 0 : (index + delta + queue.length) % queue.length;
        const target = queue[nextIndex];
        if (!target) return;
        if (currentId) {
          try {
            await stopSound(currentId);
          } catch {
            // The current voice may already have ended.
          }
        }
        const next = await playSound(target.id);
        setPlayback(next);
        setCurrentId(target.id);
        endedRef.current = false;
        announce(t("正在播放 {0}", [target.title]));
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : String(reason));
      } finally {
        advancingRef.current = false;
      }
    },
    [announce, currentId, desktop, queue],
  );

  useEffect(() => {
    if (!latestVoiceId) return;
    if (currentId && active.has(currentId)) return;
    setCurrentId(latestVoiceId);
    endedRef.current = false;
  }, [active, currentId, latestVoiceId]);

  useEffect(() => {
    if (!currentId) {
      endedRef.current = false;
      return;
    }
    if (currentVoice) {
      endedRef.current = true;
      return;
    }
    if (endedRef.current && autoNext) {
      endedRef.current = false;
      void handleAdvance(1);
    }
  }, [autoNext, currentId, currentVoice, handleAdvance]);

  const handleTogglePause = useCallback(async () => {
    if (!desktop || !currentId || !currentVoice) return;
    try {
      setPlayback(currentVoice.paused ? await resumeSound(currentId) : await pauseSound(currentId));
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [currentId, currentVoice, desktop]);

  const handleSeek = useCallback(
    async (seconds: number) => {
      if (!desktop || !currentId) return;
      try {
        setPlayback(await seekSound(currentId, seconds));
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : String(reason));
      }
    },
    [currentId, desktop],
  );

  const handleStopCurrent = useCallback(async () => {
    if (!desktop || !currentId) return;
    try {
      setPlayback(await stopSound(currentId));
      setCurrentId(null);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [currentId, desktop]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const slot = PAD_KEYS.indexOf(event.key.toUpperCase());
      if (slot < 0) return;
      const pad = board.slots[slot];
      if (!pad?.sound || pad.sound.missing) return;
      event.preventDefault();
      void handlePlay(pad.sound);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [board.slots, handlePlay]);

  const audio = playback.audio;
  const outputAvailable = audio.available;

  return (
    <div className="page soundboard-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">LOCAL PLAYBACK</span>
          <h1>{t("音效播放")}</h1>
          <p>{t("像 Soundpad 一样点按槽位或按全局快捷键播放音效/音乐；在下方选择播放到哪个输出设备。")}</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">16 PADS</span>
          <span className="status-stamp">
            <span className={`status-dot ${outputAvailable ? "" : "is-off"}`} />
            {outputAvailable ? "OUTPUT READY" : "OUTPUT OFFLINE"}
          </span>
        </div>
      </header>

      {!desktop ? (
        <div className="notice-banner is-quiet" role="status">
          <Icon name="info" size={16} />
          <div>
            <strong>{t("浏览器预览不打开音频设备")}</strong>
            <p>{t("这里可以检查布局；请在真实桌面应用中导入和播放。")}</p>
          </div>
        </div>
      ) : null}

      {!outputAvailable && desktop ? (
        <div className="notice-banner" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>{t("默认输出设备不可用")}</strong>
            <p>{audio.error ?? t("请检查 Windows 音频输出设备。")}</p>
          </div>
        </div>
      ) : null}

      {!data.storageReady && data.storageError ? (
        <div className="notice-banner" role="status">
          <Icon name="alert" size={16} />
          <div>
            <strong>{t("音乐库存储不可用")}</strong>
            <p>{data.storageError}</p>
          </div>
        </div>
      ) : null}

      <div className="transport-bar">
        <button
          type="button"
          className="button button-primary"
          onClick={() => void handleImport()}
          disabled={!canImport}
        >
          <Icon name="plus" size={15} />
          {busy ? t("处理中…") : t("导入音频")}
        </button>
        <button type="button" className="button button-ghost" onClick={() => void handleStopAll()} disabled={!desktop}>
          <Icon name="stop" size={14} />
          {t("全部停止")}
        </button>
        <label className="play-to">
          <span>{t("播放到")}</span>
          <select
            value={selectedOutput}
            onChange={(event) => void changeOutput(event.target.value)}
            disabled={!desktop || savingOutput || devices.outputs.length === 0}
            aria-label={t("播放输出设备")}
          >
            <option value="">{t("跟随系统默认")}</option>
            {devices.outputs.map((device) => (
              <option key={device.name} value={device.name}>
                {device.name}
              </option>
            ))}
          </select>
        </label>
        <div className="volume-control">
          <Icon name="volume" size={15} />
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={volume}
            onChange={(event) => {
              volumeTouched.current = true;
              setVolume(Number(event.target.value));
            }}
            aria-label={t("主音量")}
          />
          <span>{volume}%</span>
        </div>
        <div className="transport-stat">
          <span className={activeCount > 0 ? "live-dot is-active" : "live-dot"} />
          {activeCount > 0 ? t("{0} 路播放中", [activeCount]) : t("空闲")}
        </div>
        <span className="transport-count">{board.soundCount} {t("个音效")}</span>
      </div>

      <section className="now-playing" aria-label={t("当前播放")}>
        <div className="now-playing-head">
          <span className="card-index">{t("NOW PLAYING / 当前曲目")}</span>
          <strong>{currentSound?.title ?? t("未选择曲目")}</strong>
          <small>
            {queue.length > 0
              ? t("{0} / {1} · 播放队列", [currentId ? Math.max(1, queue.findIndex((sound) => sound.id === currentId) + 1) : 0, queue.length])
              : t("从音效播放槽位点击一个开始")}
          </small>
        </div>
        <div className="now-playing-controls">
          <button
            type="button"
            className="transport-button"
            aria-label={t("上一首")}
            onClick={() => void handleAdvance(-1)}
            disabled={!desktop || queue.length === 0}
          >
            <Icon name="previous" size={15} />
          </button>
          <button
            type="button"
            className="transport-button is-primary"
            aria-label={currentVoice?.paused ? t("继续播放") : t("暂停播放")}
            onClick={() => void handleTogglePause()}
            disabled={!desktop || !currentVoice}
          >
            <Icon name={currentVoice?.paused ? "play" : "pause"} size={16} />
          </button>
          <button
            type="button"
            className="transport-button"
            aria-label={t("下一首")}
            onClick={() => void handleAdvance(1)}
            disabled={!desktop || queue.length === 0}
          >
            <Icon name="next" size={15} />
          </button>
          <button
            type="button"
            className="transport-button"
            aria-label={t("停止当前曲目")}
            onClick={() => void handleStopCurrent()}
            disabled={!desktop || !currentId}
          >
            <Icon name="stop" size={14} />
          </button>
          <label className="auto-next">
            <input
              type="checkbox"
              checked={autoNext}
              onChange={(event) => setAutoNext(event.target.checked)}
            />
            <span>{t("连续播放")}</span>
          </label>
        </div>
        <div className="now-playing-seek">
          <span>{formatDuration(Math.round(currentPosition * 1000))}</span>
          <input
            type="range"
            min="0"
            max={Math.max(0.1, currentDuration)}
            step="0.1"
            value={Math.min(currentPosition, Math.max(0.1, currentDuration))}
            onChange={(event) => void handleSeek(Number(event.target.value))}
            disabled={!desktop || !currentVoice}
            aria-label={t("播放进度")}
          />
          <span>{formatDuration(Math.round(currentDuration * 1000))}</span>
        </div>
      </section>

      {message ? (
        <div className="soundboard-message" role="status">
          <Icon name={errors.length ? "alert" : "info"} size={15} />
          <span>{message}</span>
        </div>
      ) : null}

      {errors.length > 0 ? (
        <div className="soundboard-errors" role="status">
          {errors.map((error, index) => (
            <p key={`${index}-${error}`}>{error}</p>
          ))}
        </div>
      ) : null}

      <div className="soundboard-layout">
        <section className="pad-grid" aria-label={t("音效播放槽位")}>
          {board.slots.map((pad, index) => (
            <PadCard
              key={pad.slot}
              pad={pad}
              hotkey={PAD_KEYS[index] ?? String(index + 1)}
              activeVoice={pad.sound ? active.get(pad.sound.id) : undefined}
              preparing={Boolean(pad.sound && preparingId === pad.sound.id)}
              disabled={!desktop || !data.storageReady || busy}
              onPlay={() => pad.sound && void handlePlay(pad.sound)}
              onClear={() => void handleClear(pad)}
              onImport={() => void handleImport()}
            />
          ))}
        </section>

        <aside className="soundboard-side">
          <section className="panel output-card">
            <div className="panel-head">
              <div>
                <span className="card-index">OUTPUT / DEVICE</span>
                <h2>{t("输出设备")}</h2>
              </div>
              <Icon name="volume" size={18} />
            </div>
            <div className={`audio-status ${outputAvailable ? "is-available" : "is-offline"}`}>
              <span className="audio-dot" />
              {outputAvailable ? t("设备已就绪") : t("设备不可用")}
            </div>
            <button
              type="button"
              className="text-link audio-reconnect"
              onClick={() => void handleReconnect()}
              disabled={!desktop || reconnecting}
            >
              <Icon name="refresh" size={12} />
              {reconnecting ? t("正在检测…") : t("重新检测输出")}
            </button>
            <dl className="data-list audio-details">
              <div>
                <dt>{t("设备")}</dt>
                <dd title={audio.deviceName}>{audio.deviceName}</dd>
              </div>
              <div>
                <dt>{t("格式")}</dt>
                <dd>{formatRate(audio.sampleRate)} · {formatChannels(audio.channels)}</dd>
              </div>
            </dl>
            <p className="panel-note">
              {t("选择播放到耳机/扬声器；需要送进游戏或聊天软件时，在设置里启用语音输出并选择 CABLE Input。")}
            </p>
          </section>

          <section className="panel pad-help-card">
            <div className="panel-head">
              <div>
                <span className="card-index">QUICK START</span>
                <h2>{t("怎么用")}</h2>
              </div>
              <Icon name="folder" size={18} />
            </div>
            <ol className="pad-help-list">
              <li>{t("点击空槽位或“导入音频”选择文件。")}</li>
              <li>{t("点击音效槽位播放；再次点击可叠加播放。")}</li>
              <li>{t("使用")} <kbd>1</kbd>–<kbd>4</kbd>、<kbd>Q</kbd>–<kbd>R</kbd>、<kbd>A</kbd>–<kbd>F</kbd>、<kbd>Z</kbd>–<kbd>V</kbd> {t("触发。")}</li>
            </ol>
            <p className="format-note">{t("支持 WAV / MP3 / FLAC / OGG / M4A(AAC)。")}</p>
          </section>

          <section className="panel global-keys-card">
            <div className="panel-head">
              <div>
                <span className="card-index">GLOBAL / BACKGROUND</span>
                <h2>{t("全局热键")}</h2>
              </div>
              <Icon name="hash" size={18} />
            </div>
            <div className="global-toggle-row">
              <div>
                <strong>{t("Ctrl+Alt + 槽位键")}</strong>
                <small>{t("窗口最小化时也能触发")}</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={globalHotkeysEnabled}
                aria-label={t("启用全局热键")}
                className={`switch ${globalHotkeysEnabled ? "is-on" : ""}`}
                disabled={!desktop}
                onClick={() => onToggleGlobalHotkeys(!globalHotkeysEnabled)}
              >
                <span />
              </button>
            </div>
            <div className="global-status" role="status" aria-live="polite">
              <span className={`live-dot ${globalHotkeyStatus.registered > 0 ? "is-active" : ""}`} />
              {!desktop
                ? t("仅桌面应用可用")
                : globalHotkeyStatus.loading
                  ? t("正在注册全局热键…")
                  : globalHotkeysEnabled
                    ? t("{0}/{1} 已注册", [globalHotkeyStatus.registered, globalHotkeyStatus.total])
                    : t("已关闭")}
            </div>
            {globalHotkeysEnabled && globalHotkeyStatus.errors.length > 0 ? (
              <div className="hotkey-errors">
                {globalHotkeyStatus.errors.slice(0, 3).map((error, index) => (
                  <p key={`${index}-${error}`}>{error}</p>
                ))}
                {globalHotkeyStatus.errors.length > 3 ? (
                  <p>{t("另有")} {globalHotkeyStatus.errors.length - 3} {t("项组合被其他应用占用。")}</p>
                ) : null}
              </div>
            ) : null}
            {globalHotkeySettingError ? (
              <p className="inline-error">{globalHotkeySettingError}</p>
            ) : null}
          </section>
        </aside>
      </div>

      <footer className="page-foot">
        <span>{t("聆境 Auralis · 音效播放")}</span>
        <span>LOCAL FILE / NO CLOUD / NO DRIVER</span>
      </footer>
    </div>
  );
}

interface PadCardProps {
  pad: PadView;
  hotkey: string;
  activeVoice?: ActiveVoice;
  preparing: boolean;
  disabled: boolean;
  onPlay: () => void;
  onClear: () => void;
  onImport: () => void;
}

function PadCard({ pad, hotkey, activeVoice, preparing, disabled, onPlay, onClear, onImport }: PadCardProps) {
  const sound = pad.sound;
  if (!sound) {
    return (
      <article className="pad-card is-empty">
        <div className="pad-head">
          <span className="pad-hotkey">{hotkey}</span>
          <span className="pad-index">{String(pad.slot + 1).padStart(2, "0")}</span>
        </div>
        <button
          type="button"
          className="pad-empty-button"
          onClick={onImport}
          disabled={disabled}
          aria-label={t("导入音频到槽位 {0}", [pad.slot + 1])}
        >
          <span className="pad-plus"><Icon name="plus" size={18} /></span>
          <span>{t("空槽位")}</span>
          <small>{t("点击导入")}</small>
        </button>
      </article>
    );
  }

  const progress = activeVoice && activeVoice.durationSeconds > 0
    ? Math.min(1, Math.max(0, activeVoice.positionSeconds / activeVoice.durationSeconds))
    : 0;
  const peaks = sound.peaks.length > 0
    ? Array.from({ length: 48 }, (_, index) => sound.peaks[Math.floor((index * sound.peaks.length) / 48)] ?? 0)
    : Array.from({ length: 48 }, () => 0);

  return (
    <article className={`pad-card ${activeVoice ? "is-active" : ""} ${sound.missing ? "is-missing" : ""}`}>
      <div className="pad-head">
        <span className="pad-hotkey">{hotkey}</span>
        <span className="pad-duration">{formatDuration(sound.durationMs)}</span>
        <button
          type="button"
          className="pad-clear"
          onClick={onClear}
          aria-label={t("清空槽位 {0}", [pad.slot + 1])}
          title={t("清空槽位（保留音乐库记录）")}
        >
          <Icon name="close" size={12} />
        </button>
      </div>
      <button
        type="button"
        className="pad-trigger"
        onClick={onPlay}
        disabled={sound.missing}
        title={sound.missing ? t("文件缺失：{0}", [sound.path]) : t("播放 {0}", [sound.title])}
      >
        <span className="pad-wave" aria-hidden="true">
          {peaks.map((peak, index) => (
            <span key={index} style={{ height: `${Math.max(5, peak * 100)}%` }} />
          ))}
        </span>
        <span className="pad-title">{sound.title}</span>
        <span className={`pad-state ${sound.missing ? "is-missing" : ""}`}>
          {sound.missing ? t("文件缺失") : preparing ? t("准备中…") : activeVoice ? t("播放中") : t("点击播放")}
        </span>
      </button>
      {activeVoice ? (
        <span className="pad-progress" aria-hidden="true">
          <span style={{ width: `${progress * 100}%` }} />
        </span>
      ) : null}
    </article>
  );
}
