import { invoke } from "@tauri-apps/api/core";
import type { BootstrapPayload, ThemeMode } from "./types";
import { readStoredTheme } from "./lib/theme";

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
      product: "浏览器预览",
      displayVersion: "WebView",
      build: 0,
      architecture: "web",
      supported: true,
      label: "浏览器预览（非桌面运行时）",
    },
    capabilities: [
      {
        id: "per-application-capture",
        label: "应用级音频采集",
        available: false,
        minimum: "Windows 11 22H2（Build 22621）",
        current: "浏览器预览无法读取 Windows 构建号",
        reason: "请在桌面应用中检测系统能力",
        alternative: "系统声音采集",
      },
      {
        id: "device-usage",
        label: "扬声器 / 麦克风占用检测",
        available: false,
        minimum: "Windows 10 22H2（Build 19045）",
        current: "浏览器预览无法读取 Windows 构建号",
        reason: "请在桌面应用中检测系统能力",
        alternative: "Windows 声音设置",
      },
    ],
    theme: readStoredTheme(),
    paths: {
      dataRoot: "浏览器预览不写入本地数据",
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

