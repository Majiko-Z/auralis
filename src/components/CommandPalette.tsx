import { t } from "../lib/i18n";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { LibraryView, PageId } from "../types";
import { getLibrary } from "../api";
import { Icon, type IconName } from "./Icon";
import { useFocusTrap } from "../hooks/useFocusTrap";

type Command = {
  id: string;
  group: string;
  label: string;
  hint: string;
  keywords: string;
  icon: IconName;
  run: () => void;
};

export function CommandPalette({
  onClose,
  onNavigate,
  onToggleTheme,
  onStopAll,
  onPlaySound,
}: {
  onClose: () => void;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  onStopAll: () => void;
  onPlaySound: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [library, setLibrary] = useState<LibraryView | null>(null);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, onClose);

  useEffect(() => {
    let cancelled = false;
    void getLibrary()
      .then((next) => {
        if (!cancelled) setLibrary(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const commands = useMemo<Command[]>(() => {
    const base: Command[] = [
      { id: "overview", group: t("导航"), label: t("概览"), hint: t("工作台状态"), keywords: t("overview home 概览"), icon: "overview", run: () => onNavigate("overview") },
      { id: "soundboard", group: t("导航"), label: t("音效播放"), hint: t("选音效、选输出设备、快捷键"), keywords: t("soundboard pads 音效播放"), icon: "soundboard", run: () => onNavigate("soundboard") },
      { id: "library", group: t("导航"), label: t("音乐库"), hint: t("导入、整理、预览"), keywords: t("library 音乐库 导入"), icon: "library", run: () => onNavigate("library") },
      { id: "devices", group: t("导航"), label: t("设备占用"), hint: t("Windows 音频会话"), keywords: t("devices sessions 设备占用"), icon: "device", run: () => onNavigate("device-usage") },
      { id: "capture", group: t("导航"), label: t("应用音频转发"), hint: t("应用 A 的声音送到应用 B"), keywords: t("capture loopback 采集 回环"), icon: "capture", run: () => onNavigate("capture") },
      { id: "settings", group: t("导航"), label: t("设置"), hint: t("输出设备、快捷键、安装"), keywords: t("settings 设置 音频"), icon: "settings", run: () => onNavigate("settings") },
      { id: "theme", group: t("操作"), label: t("切换明暗主题"), hint: t("白底黑字 / 黑底白字"), keywords: t("theme dark light 主题"), icon: "moon", run: onToggleTheme },
      { id: "stop", group: t("操作"), label: t("停止所有声音"), hint: t("清空当前播放"), keywords: t("stop 停止 播放"), icon: "stop", run: onStopAll },
    ];
    if (!library) return base;
    const soundCommands: Command[] = library.sounds.map((entry) => {
      const collection = library.collections.find((item) => item.id === entry.collectionId)?.name;
      const slot = entry.assignedSlot === null ? t("未分配") : t("槽位 {0}", [entry.assignedSlot + 1]);
      const seconds = (entry.sound.durationMs / 1000).toFixed(1);
      return {
        id: `sound-${entry.sound.id}`,
        group: t("素材"),
        label: entry.sound.title || entry.sound.path.split(/[\\/]/).pop() || t("未命名素材"),
        hint: t("{0} · {1}s{2}{3}", [slot, seconds, collection ? ` · ${collection}` : "", entry.sound.missing ? " · 缺失" : ""]),
        keywords: `${entry.sound.path} ${entry.tags.join(" ")} ${collection ?? ""}`,
        icon: "soundboard",
        run: () => onPlaySound(entry.sound.id),
      };
    });
    const collectionCommands: Command[] = library.collections.map((collection) => ({
      id: `collection-${collection.id}`,
      group: t("分区"),
      label: collection.name,
      hint: t("{0} 个素材", [collection.count]),
      keywords: t("collection folder 分区 {0}", [collection.name]),
      icon: "library",
      run: () => onNavigate("library"),
    }));
    return [...base, ...collectionCommands, ...soundCommands];
  }, [library, onNavigate, onPlaySound, onStopAll, onToggleTheme]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commands.filter((command) => command.group !== t("素材"));
    return commands
      .filter((command) =>
        `${command.label} ${command.hint} ${command.keywords}`.toLowerCase().includes(normalized),
      )
      .slice(0, 12);
  }, [commands, query]);

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(filtered.length - 1, 0)));
  }, [filtered.length]);

  function run(command: Command | undefined) {
    if (!command) return;
    onClose();
    command.run();
  }

  function onKeyDown(event: ReactKeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((current) => (current + 1) % Math.max(filtered.length, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((current) => (current - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(filtered[index]);
    }
  }

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(".palette-item.is-active");
    active?.scrollIntoView({ block: "nearest" });
  }, [index]);

  return (
    <div className="palette-overlay" role="presentation" onMouseDown={onClose}>
      <div
        className="palette"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("命令面板")}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="palette-input">
          <Icon name="hash" size={14} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={t("搜索素材、分区或页面…")}
            aria-label={t("全局搜索")}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {filtered.length === 0 ? (
            <p className="palette-empty">{t("没有匹配的素材、分区或命令。")}</p>
          ) : (
            filtered.map((command, itemIndex) => (
              <button
                type="button"
                key={command.id}
                className={`palette-item ${itemIndex === index ? "is-active" : ""}`}
                onMouseEnter={() => setIndex(itemIndex)}
                onClick={() => run(command)}
              >
                <span className="palette-icon">
                  <Icon name={command.icon} size={14} />
                </span>
                <span className="palette-copy">
                  <strong>{command.label}</strong>
                  <small>{command.hint}</small>
                </span>
                <span className="palette-group">{command.group}</span>
              </button>
            ))
          )}
        </div>
        <footer className="palette-foot">
          <span>{t("↑↓ 选择")}</span>
          <span>{t("↵ 执行")}</span>
          <span>Ctrl + K</span>
        </footer>
      </div>
    </div>
  );
}
