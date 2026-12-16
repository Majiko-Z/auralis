import { t } from "./lib/i18n";
import { invoke } from "@tauri-apps/api/core";
import type {
  BootstrapPayload,
  DuplicateScanResult,
  ImportResult,
  LibraryView,
  AudioDevicesView,
  AudioInfo,
  AudioSessionInfo,
  AppCaptureStatus,
  AppCaptureConfig,
  LoopbackStatus,
  PlaybackState,
  SoundboardView,
  VoiceStatus,
  ThemeMode,
} from "./types";
import { readStoredTheme } from "./lib/theme";
import { DEFAULT_GLOBAL_SHORTCUTS, DEFAULT_TRANSPORT_SHORTCUTS } from "./lib/hotkeys";

const BROWSER_SLOTS = Array.from({ length: 16 }, (_, slot) => ({ slot, sound: null }));

function emptyBoard(): SoundboardView {
  return { slots: BROWSER_SLOTS.map((slot) => ({ ...slot })), soundCount: 0 };
}

function browserAudio(): AudioInfo {
  return {
    available: false,
    deviceName: t("浏览器预览"),
    sampleRate: 0,
    channels: 0,
    error: t("浏览器预览不打开音频设备"),
  };
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function browserPreview(): BootstrapPayload {
  const now = Math.floor(Date.now() / 1000);
  return {
    runtime: "browser",
    appVersion: __APP_VERSION__,
    buildProfile: "browser",
    os: {
      product: t("浏览器预览"),
      displayVersion: "WebView",
      build: 0,
      architecture: "web",
      supported: true,
      label: t("浏览器预览（非桌面运行时）"),
    },
    capabilities: [
      {
        id: "per-application-capture",
        label: t("应用级音频采集"),
        available: false,
        minimum: "Windows 11 22H2（Build 22621）",
        current: t("浏览器预览无法读取 Windows 构建号"),
        reason: t("请在桌面应用中检测系统能力"),
        alternative: t("系统声音采集"),
      },
      {
        id: "device-usage",
        label: t("扬声器 / 麦克风占用检测"),
        available: false,
        minimum: "Windows 10 22H2（Build 19045）",
        current: t("浏览器预览无法读取 Windows 构建号"),
        reason: t("请在桌面应用中检测系统能力"),
        alternative: t("Windows 声音设置"),
      },
    ],
    theme: readStoredTheme(),
    audio: browserAudio(),
    soundboard: emptyBoard(),
    masterVolume: 1,
    globalHotkeysEnabled: false,
    globalHotkeys: [...DEFAULT_GLOBAL_SHORTCUTS],
    globalTransportHotkeys: [...DEFAULT_TRANSPORT_SHORTCUTS],
    voice: {
      enabled: false,
      volume: 1,
      device: null,
      delayMs: 0,
      soundboardSend: true,
      systemRoute: false,
      systemVolume: 1,
      systemMuted: false,
      systemDelayMs: 0,
      audio: browserAudio(),
    },
    onboardingSeen: true,
    uninstallKeepData: false,
    autostart: false,
    startMinimized: false,
    paths: {
      dataRoot: t("浏览器预览不写入本地数据"),
      database: "—",
      uninstallMeta: "—",
    },
    installMeta: {
      schemaVersion: 1,
      installId: "browser-preview",
      firstInstalledAtUnix: now,
      lastStartedAtUnix: now,
      lastVersion: __APP_VERSION__,
    },
    schemaVersion: 1,
    storageReady: false,
    storageError: null,
    warnings: [],
  };
}

export async function loadBootstrap(): Promise<BootstrapPayload> {
  if (!isTauriRuntime()) {
    return browserPreview();
  }
  return invoke<BootstrapPayload>("bootstrap");
}

export async function persistTheme(theme: ThemeMode): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke("set_theme", { theme });
}

export function isDesktopRuntime(): boolean {
  return isTauriRuntime();
}

export async function pickAudioFiles(): Promise<string[]> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不支持导入音频"));
  }
  return invoke<string[]>("import_audio_dialog");
}

export async function importAudio(
  paths: string[],
  assignSlots = true,
): Promise<ImportResult> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不支持导入音频"));
  }
  return invoke<ImportResult>("import_audio", { paths, assignSlots });
}

export async function resolveDuplicates(keepId: string): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持重复项处理"));
  return invoke<LibraryView>("resolve_duplicates", { keepId });
}

export async function scanDuplicates(): Promise<DuplicateScanResult> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不支持重复项扫描"));
  }
  return invoke<DuplicateScanResult>("scan_duplicates");
}

export async function getLibrary(
  query = "",
  filter = "all",
  collectionId: string | null = null,
  tag: string | null = null,
  sort = "recent",
): Promise<LibraryView> {
  if (!isTauriRuntime()) {
    return {
      sounds: [],
      collections: [],
      tags: [],
      total: 0,
      assigned: 0,
      unassigned: 0,
      missing: 0,
      duplicateFiles: 0,
      duplicateGroups: 0,
    };
  }
  return invoke<LibraryView>("get_library", {
    query,
    filter,
    collectionId,
    tag,
    sort,
  });
}

export async function createCollection(name: string): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持分区"));
  return invoke<LibraryView>("create_collection", { name });
}

export async function deleteCollection(id: string): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持分区"));
  return invoke<LibraryView>("delete_collection", { id });
}

export async function setSoundCollection(
  soundId: string,
  collectionId: string | null,
): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持分区"));
  return invoke<LibraryView>("set_sound_collection", { soundId, collectionId });
}

export async function pickRelocationFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const paths = await invoke<string[]>("relocate_audio_dialog");
  return paths[0] ?? null;
}

export async function relocateSound(
  id: string,
  path: string,
): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持重新定位"));
  return invoke<LibraryView>("relocate_sound", { id, path });
}

export async function batchMoveSounds(
  soundIds: string[],
  collectionId: string | null,
): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持批量移动"));
  return invoke<LibraryView>("batch_move_sounds", { soundIds, collectionId });
}

export async function batchAddTags(
  soundIds: string[],
  tags: string[],
): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持批量标签"));
  return invoke<LibraryView>("batch_add_tags", { soundIds, tags });
}

export async function batchRemoveSounds(soundIds: string[]): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持批量移除"));
  return invoke<LibraryView>("batch_remove_sounds", { soundIds });
}

export async function setSoundTags(
  soundId: string,
  tags: string[],
): Promise<LibraryView> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持标签"));
  return invoke<LibraryView>("set_sound_tags", { soundId, tags });
}

export async function assignSoundSlot(
  soundId: string,
  slot: number,
): Promise<LibraryView> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不支持音乐库"));
  }
  return invoke<LibraryView>("assign_sound_slot", { soundId, slot });
}

export async function removeSound(id: string): Promise<LibraryView> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不支持音乐库"));
  }
  return invoke<LibraryView>("remove_sound", { id });
}

export async function getSoundCover(id: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("get_sound_cover", { id });
}

export async function playSound(id: string): Promise<PlaybackState> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不打开音频设备"));
  }
  return invoke<PlaybackState>("play_sound", { id });
}

export async function pauseSound(id: string): Promise<PlaybackState> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<PlaybackState>("pause_sound", { id });
}

export async function resumeSound(id: string): Promise<PlaybackState> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<PlaybackState>("resume_sound", { id });
}

export async function seekSound(id: string, seconds: number): Promise<PlaybackState> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<PlaybackState>("seek_sound", { id, seconds });
}

export async function stopSound(id: string): Promise<PlaybackState> {
  if (!isTauriRuntime()) {
    return { audioAvailable: false, masterVolume: 1, voices: [], audio: browserAudio() };
  }
  return invoke<PlaybackState>("stop_sound", { id });
}

export async function stopAll(): Promise<PlaybackState> {
  if (!isTauriRuntime()) {
    return { audioAvailable: false, masterVolume: 1, voices: [], audio: browserAudio() };
  }
  return invoke<PlaybackState>("stop_all");
}

export async function getPlaybackState(): Promise<PlaybackState> {
  if (!isTauriRuntime()) {
    return { audioAvailable: false, masterVolume: 1, voices: [], audio: browserAudio() };
  }
  return invoke<PlaybackState>("get_playback_state");
}

export async function setMasterVolume(volume: number): Promise<PlaybackState> {
  if (!isTauriRuntime()) {
    return { audioAvailable: false, masterVolume: volume, voices: [], audio: browserAudio() };
  }
  return invoke<PlaybackState>("set_master_volume", { volume });
}

export async function playSlot(slot: number): Promise<PlaybackState> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不打开音频设备"));
  }
  return invoke<PlaybackState>("play_slot", { slot });
}

export async function getVoiceStatus(): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("get_voice_status");
}

export async function configureVoice(
  enabled: boolean,
  device: string | null,
  volume: number,
  delayMs = 0,
): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("configure_voice", { enabled, device, volume, delayMs });
}

export async function setSystemVoiceDelay(delayMs: number): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("set_system_voice_delay", { delayMs });
}

export async function setSystemVoiceMute(muted: boolean): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("set_system_voice_mute", { muted });
}

export async function setSystemVoiceVolume(volume: number): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("set_system_voice_volume", { volume });
}

export async function setSystemVoiceRoute(enabled: boolean): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("set_system_voice_route", { enabled });
}

export async function setSoundboardVoiceSend(enabled: boolean): Promise<VoiceStatus> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不打开音频设备"));
  return invoke<VoiceStatus>("set_soundboard_voice_send", { enabled });
}

export async function getSavedAppCaptures(): Promise<AppCaptureConfig[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureConfig[]>("get_saved_app_captures");
}

export async function restoreAppCaptures(): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("restore_app_captures");
}

export async function getAppCaptures(): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("get_app_captures");
}

export async function startAppCapture(
  pid: number,
  gain: number,
  delayMs: number,
  route: string,
): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("start_app_capture", { pid, gain, delayMs, route });
}

export async function setAppCaptureRoute(
  pid: number,
  route: string,
): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("set_app_capture_route", { pid, route });
}

export async function setAppCaptureMute(
  pid: number,
  muted: boolean,
): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("set_app_capture_mute", { pid, muted });
}

export async function stopAppCapture(pid: number): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("stop_app_capture", { pid });
}

export async function stopAllAppCaptures(): Promise<AppCaptureStatus[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AppCaptureStatus[]>("stop_all_app_captures");
}

const emptyLoopback: LoopbackStatus = {
  running: false,
  available: false,
  peak: 0,
  rms: 0,
  sampleRate: 48_000,
  channels: 2,
  error: t("浏览器预览不打开系统回环采集"),
};

export async function getLoopbackStatus(): Promise<LoopbackStatus> {
  if (!isTauriRuntime()) return emptyLoopback;
  return invoke<LoopbackStatus>("get_loopback_status");
}

export async function startLoopback(): Promise<LoopbackStatus> {
  if (!isTauriRuntime()) return emptyLoopback;
  return invoke<LoopbackStatus>("start_loopback");
}

export async function stopLoopback(): Promise<LoopbackStatus> {
  if (!isTauriRuntime()) return emptyLoopback;
  return invoke<LoopbackStatus>("stop_loopback");
}

export async function getAudioSessions(): Promise<AudioSessionInfo[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AudioSessionInfo[]>("get_audio_sessions");
}

export async function getAudioDevices(): Promise<AudioDevicesView> {
  if (!isTauriRuntime()) {
    return { outputs: [], inputs: [] };
  }
  return invoke<AudioDevicesView>("get_audio_devices");
}

export async function setOutputDevice(name: string | null): Promise<AudioInfo> {
  if (!isTauriRuntime()) {
    throw new Error(t("浏览器预览不打开音频设备"));
  }
  return invoke<AudioInfo>("set_output_device", { name });
}

export async function reconnectAudio(): Promise<AudioInfo> {
  if (!isTauriRuntime()) {
    return browserAudio();
  }
  return invoke<AudioInfo>("reconnect_audio");
}

export async function setGlobalHotkeyBindings(bindings: string[]): Promise<string[]> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不注册全局快捷键"));
  return invoke<string[]>("set_global_hotkey_bindings", { bindings });
}

export async function installVbCable(): Promise<string> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持安装虚拟音频设备"));
  return invoke<string>("install_vb_cable");
}

export async function openVbCablePage(): Promise<void> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持打开 VB-CABLE 页面"));
  return invoke<void>("open_vb_cable_page");
}

export async function openUserGuide(): Promise<string> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持打开内置指南"));
  return invoke<string>("open_user_guide");
}

export async function userGuidePath(): Promise<string> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持内置指南"));
  return invoke<string>("user_guide_path");
}

export async function exportDiagnostics(path?: string): Promise<string> {
  if (!isTauriRuntime()) throw new Error(t("浏览器预览不支持导出诊断包"));
  return invoke<string>("export_diagnostics", { path: path ?? null });
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("set_autostart", { enabled });
}

export async function setUninstallKeepData(keep: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("set_uninstall_keep_data", { keep });
}

export async function setOnboardingSeen(seen: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_onboarding_seen", { seen });
}

export async function setGlobalTransportHotkeys(bindings: string[]): Promise<string[]> {
  if (!isTauriRuntime()) return bindings;
  return invoke<string[]>("set_global_transport_hotkey_bindings", { bindings });
}

export async function setGlobalHotkeysEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  return invoke<boolean>("set_global_hotkeys_enabled", { enabled });
}

export async function clearSlot(slot: number): Promise<SoundboardView> {
  if (!isTauriRuntime()) {
    return emptyBoard();
  }
  return invoke<SoundboardView>("clear_slot", { slot });
}

export async function getSoundboard(): Promise<SoundboardView> {
  if (!isTauriRuntime()) {
    return emptyBoard();
  }
  return invoke<SoundboardView>("get_soundboard");
}

