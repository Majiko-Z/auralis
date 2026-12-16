import { t } from "./lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { BootstrapPayload, PageId } from "./types";
import { isDesktopRuntime, loadBootstrap, playSound, setGlobalHotkeyBindings, setGlobalHotkeysEnabled, setGlobalTransportHotkeys, setOnboardingSeen, stopAll } from "./api";
import { pageMeta } from "./lib/pages";
import { DEFAULT_GLOBAL_SHORTCUTS, DEFAULT_TRANSPORT_SHORTCUTS } from "./lib/hotkeys";
import { useTheme } from "./hooks/useTheme";
import { useGlobalHotkeys } from "./hooks/useGlobalHotkeys";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { PlaybackQueueBar } from "./components/PlaybackQueueBar";
import { OverviewPage } from "./pages/OverviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SoundboardPage } from "./pages/SoundboardPage";
import { LibraryPage } from "./pages/LibraryPage";
import { DevicesPage } from "./pages/DevicesPage";
import { CapturePage } from "./pages/CapturePage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { Icon } from "./components/Icon";
import { Onboarding } from "./components/Onboarding";
import { CommandPalette } from "./components/CommandPalette";
import { AnnouncerProvider } from "./lib/announcer";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: BootstrapPayload }
  | { status: "error"; message: string };

export default function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    if (state.status !== "ready" || state.data.runtime !== "desktop") return;
    const window = getCurrentWindow();
    if (state.data.startMinimized) {
      void window.hide();
    } else {
      void window.show();
    }
  }, [state]);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const data = await loadBootstrap();
      setState({ status: "ready", data });
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingScreen />;
  }

  if (state.status === "error") {
    return (
      <main className="boot-screen">
        <div className="boot-card">
          <img src="/auralis-mark.svg" width={76} height={76} alt="" className="boot-mark" />
          <span className="eyebrow">BOOTSTRAP ERROR</span>
          <h1>{t("无法载入桌面基座")}</h1>
          <p>{t("应用未能读取本地启动信息。数据不会被删除；可以先重试，或检查安装是否完整。")}</p>
          <pre>{state.message}</pre>
          <button type="button" className="button button-primary" onClick={() => void load()}>
            <Icon name="refresh" size={15} />
            {t("重新载入")}
          </button>
        </div>
      </main>
    );
  }

  return <Workspace data={state.data} />;
}

function Workspace({ data }: { data: BootstrapPayload }) {
  const [page, setPage] = useState<PageId>("overview");
  const [onboarding, setOnboarding] = useState(
    isDesktopRuntime() && !data.onboardingSeen,
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [globalHotkeysEnabled, setGlobalHotkeysEnabledState] = useState(
    data.globalHotkeysEnabled,
  );
  const [hotkeySettingError, setHotkeySettingError] = useState<string | null>(null);
  const [hotkeyBindings, setHotkeyBindings] = useState<string[]>(
    data.globalHotkeys?.length === DEFAULT_GLOBAL_SHORTCUTS.length
      ? data.globalHotkeys
      : DEFAULT_GLOBAL_SHORTCUTS,
  );
  const [transportBindings, setTransportBindings] = useState<string[]>(
    data.globalTransportHotkeys?.length === DEFAULT_TRANSPORT_SHORTCUTS.length
      ? data.globalTransportHotkeys
      : DEFAULT_TRANSPORT_SHORTCUTS,
  );
  const theme = useTheme(data.theme);
  const hotkeys = useGlobalHotkeys(globalHotkeysEnabled, hotkeyBindings, transportBindings);
  const scrollRef = useRef<HTMLElement | null>(null);

  const navigate = useCallback((next: PageId) => {
    setPage(next);
  }, []);

  const toggleGlobalHotkeys = useCallback(
    async (enabled: boolean) => {
      setGlobalHotkeysEnabledState(enabled);
      setHotkeySettingError(null);
      try {
        await setGlobalHotkeysEnabled(enabled);
      } catch (reason) {
        setHotkeySettingError(
          reason instanceof Error ? reason.message : String(reason),
        );
      }
    },
    [],
  );

  const changeHotkeyBindings = useCallback(
    async (next: string[]) => {
      setHotkeySettingError(null);
      try {
        const saved = await setGlobalHotkeyBindings(next);
        setHotkeyBindings(saved);
      } catch (reason) {
        setHotkeySettingError(
          reason instanceof Error ? reason.message : String(reason),
        );
      }
    },
    [],
  );

  const changeTransportBindings = useCallback(
    async (next: string[]) => {
      setHotkeySettingError(null);
      try {
        const saved = await setGlobalTransportHotkeys(next);
        setTransportBindings(saved);
      } catch (reason) {
        setHotkeySettingError(
          reason instanceof Error ? reason.message : String(reason),
        );
      }
    },
    [],
  );

  const changeTheme = useCallback(
    (mode: Parameters<typeof theme.setMode>[0]) => {
      void theme.setMode(mode);
    },
    [theme],
  );

  useEffect(() => {
    const title = page === "settings" ? t("设置") : pageMeta(page)?.title ?? t("概览");
    document.title = t("{0} · 聆境 Auralis", [title]);
    setAnnouncement(t("{0}页面已打开", [title]));
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [page]);

  useEffect(() => {
    if (paletteOpen) setAnnouncement(t("全局搜索已打开，输入素材、分区或页面名称"));
  }, [paletteOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === ",") {
        event.preventDefault();
        setPage("settings");
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const finishOnboarding = useCallback((destination?: PageId) => {
    setOnboarding(false);
    void setOnboardingSeen(true);
    if (destination) setPage(destination);
  }, []);

  const meta = pageMeta(page);

  return (
    <AnnouncerProvider announce={setAnnouncement}>
      <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t("跳到主要内容")}
      </a>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <Sidebar page={page} theme={theme.resolved} data={data} onNavigate={navigate} />
      <div className="main-column">
        <Topbar
          page={page}
          data={data}
          themeMode={theme.mode}
          onThemeChange={changeTheme}
        />
        <PlaybackQueueBar />
        <main className="main-scroll" id="main-content" ref={scrollRef} tabIndex={-1}>
          {page === "overview" ? (
            <OverviewPage
              data={data}
              themeMode={theme.mode}
              resolvedTheme={theme.resolved}
              themeError={theme.error}
              onThemeChange={changeTheme}
              onNavigate={navigate}
            />
          ) : page === "settings" ? (
            <SettingsPage
              data={data}
              themeMode={theme.mode}
              resolvedTheme={theme.resolved}
              themeError={theme.error}
              onThemeChange={changeTheme}
              hotkeyBindings={hotkeyBindings}
              transportHotkeyBindings={transportBindings}
              hotkeyStatus={hotkeys}
              globalHotkeysEnabled={globalHotkeysEnabled}
              onToggleGlobalHotkeys={toggleGlobalHotkeys}
              hotkeySettingError={hotkeySettingError}
              onHotkeyBindingsChange={changeHotkeyBindings}
              onTransportHotkeyBindingsChange={changeTransportBindings}
            />
          ) : page === "soundboard" ? (
            <SoundboardPage
              data={data}
              globalHotkeysEnabled={globalHotkeysEnabled}
              globalHotkeyStatus={hotkeys}
              onToggleGlobalHotkeys={toggleGlobalHotkeys}
              globalHotkeySettingError={hotkeySettingError}
            />
          ) : page === "library" ? (
            <LibraryPage data={data} />
          ) : page === "device-usage" ? (
            <DevicesPage />
          ) : page === "capture" ? (
            <CapturePage data={data} />
          ) : meta ? (
            <PlaceholderPage meta={meta} data={data} onNavigate={navigate} />
          ) : (
            <OverviewPage
              data={data}
              themeMode={theme.mode}
              resolvedTheme={theme.resolved}
              themeError={theme.error}
              onThemeChange={changeTheme}
              onNavigate={navigate}
            />
          )}
        </main>
      </div>
      {paletteOpen ? (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          onNavigate={navigate}
          onToggleTheme={() => void changeTheme(theme.resolved === "dark" ? "light" : "dark")}
          onStopAll={() => void stopAll().catch(() => undefined)}
          onPlaySound={(id) => void playSound(id).catch(() => undefined)}
        />
      ) : null}
        {onboarding ? <Onboarding onFinish={finishOnboarding} /> : null}
      </div>
    </AnnouncerProvider>
  );
}

function LoadingScreen() {
  return (
    <main className="boot-screen">
      <div className="boot-card boot-loading">
        <img src="/auralis-mark.svg" width={72} height={72} alt="" className="boot-mark" />
        <span className="eyebrow">AURALIS / LOCAL WORKSPACE</span>
        <h1>{t("正在准备本地基座")}</h1>
        <p>{t("读取系统能力、安装信息与本地设置。")}</p>
        <span className="boot-progress" aria-label={t("正在载入")} />
      </div>
    </main>
  );
}
