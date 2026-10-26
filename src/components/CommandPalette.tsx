import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { PageId } from "../types";
import { Icon, type IconName } from "./Icon";

type Command = {
  id: string;
  group: "导航" | "操作";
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
}: {
  onClose: () => void;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  onStopAll: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<Command[]>(
    () => [
      { id: "overview", group: "导航", label: "概览", hint: "工作台状态", keywords: "overview home 概览", icon: "overview", run: () => onNavigate("overview") },
      { id: "soundboard", group: "导航", label: "音效板", hint: "16 槽位与快捷键", keywords: "soundboard pads 音效板", icon: "soundboard", run: () => onNavigate("soundboard") },
      { id: "library", group: "导航", label: "媒体库", hint: "搜索、导入、批量操作", keywords: "library 媒体库 导入", icon: "library", run: () => onNavigate("library") },
      { id: "devices", group: "导航", label: "设备占用", hint: "Windows 音频会话", keywords: "devices sessions 设备占用", icon: "device", run: () => onNavigate("device-usage") },
      { id: "settings", group: "导航", label: "设置", hint: "主题、音频、安装信息", keywords: "settings 设置 音频", icon: "settings", run: () => onNavigate("settings") },
      { id: "theme", group: "操作", label: "切换明暗主题", hint: "白底黑字 / 黑底白字", keywords: "theme dark light 主题", icon: "moon", run: onToggleTheme },
      { id: "stop", group: "操作", label: "停止所有声音", hint: "清空当前播放", keywords: "stop 停止 播放", icon: "stop", run: onStopAll },
    ],
    [onNavigate, onStopAll, onToggleTheme],
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commands;
    return commands.filter((command) =>
      `${command.label} ${command.hint} ${command.keywords}`.toLowerCase().includes(normalized),
    );
  }, [commands, query]);

  useEffect(() => {
    inputRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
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
            placeholder="搜索页面或动作…"
            aria-label="搜索命令"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {filtered.length === 0 ? (
            <p className="palette-empty">没有匹配的命令。</p>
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
          <span>↑↓ 选择</span>
          <span>↵ 执行</span>
          <span>Ctrl + K</span>
        </footer>
      </div>
    </div>
  );
}
