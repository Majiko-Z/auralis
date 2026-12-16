import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type {
  BootstrapPayload,
  LibrarySoundView,
  LibraryView,
  PlaybackState,
} from "../types";
import {
  assignSoundSlot,
  batchAddTags,
  batchMoveSounds,
  batchRemoveSounds,
  createCollection,
  deleteCollection,
  getLibrary,
  getPlaybackState,
  isDesktopRuntime,
  pauseSound,
  pickAudioFiles,
  pickRelocationFile,
  playSound,
  relocateSound,
  removeSound,
  resolveDuplicates,
  resumeSound,
  scanDuplicates,
  setSoundCollection,
  setSoundTags,
  stopSound,
} from "../api";
import { formatUnixDate } from "../lib/format";
import { importPathsInChunks, type ImportProgress } from "../lib/import";
import { gridColumns, virtualRange } from "../lib/virtual";
import { Icon } from "../components/Icon";
import { useAnnounce } from "../lib/announcer";

const FILTERS = [
  { id: "all", label: "全部" },
  { id: "unassigned", label: "未分配" },
  { id: "assigned", label: "已分配" },
  { id: "missing", label: "文件缺失" },
  { id: "duplicates", label: "重复项" },
] as const;

type Filter = (typeof FILTERS)[number]["id"];

const emptyLibrary: LibraryView = {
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

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function formatRate(rate: number): string {
  return rate ? `${(rate / 1000).toFixed(1)} kHz` : "—";
}

function formatChannels(channels: number): string {
  return channels === 1 ? "单声道" : channels === 2 ? "立体声" : `${channels} 声道`;
}

function waveform(peaks: number[]): number[] {
  return Array.from({ length: 52 }, (_, index) => {
    if (peaks.length === 0) return 0;
    return peaks[Math.floor((index * peaks.length) / 52)] ?? 0;
  });
}

export function LibraryPage({ data }: { data: BootstrapPayload }) {
  const desktop = isDesktopRuntime();
  const [library, setLibrary] = useState<LibraryView>(emptyLibrary);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [slotToAssign, setSlotToAssign] = useState(0);
  const [collectionFilter, setCollectionFilter] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [sort, setSort] = useState("recent");
  const [viewMode, setViewMode] = useState<"list" | "table" | "grid">("list");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchCollection, setBatchCollection] = useState("");
  const [batchTag, setBatchTag] = useState("");
  const [newCollection, setNewCollection] = useState("");
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const importCancelledRef = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [queue, setQueue] = useState<LibrarySoundView[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [queueAutoNext, setQueueAutoNext] = useState(true);
  const queueWasPlayingRef = useRef(false);
  const queueAdvancingRef = useRef(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const announce = useAnnounce();

  useEffect(() => {
    if (message) announce(message);
  }, [announce, message]);

  const selected = useMemo(
    () => library.sounds.find((item) => item.sound.id === selectedId) ?? null,
    [library.sounds, selectedId],
  );
  const activeVoice = selected
    ? playback?.voices.find((voice) => voice.soundId === selected.sound.id)
    : undefined;
  const queueCurrent = queueIndex >= 0 ? queue[queueIndex] ?? null : null;
  const queueVoice = queueCurrent
    ? playback?.voices.find((voice) => voice.soundId === queueCurrent.sound.id)
    : undefined;
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(480);
  const [viewportWidth, setViewportWidth] = useState(0);
  const listRowHeight = viewMode === "table" ? 40 : 54;
  const gridRowHeight = 156;
  const columns = gridColumns(viewportWidth);
  const gridRows = Math.ceil(library.sounds.length / columns);
  const virtual =
    viewMode === "grid"
      ? virtualRange(gridRows, gridRowHeight, scrollTop, viewportHeight)
      : virtualRange(library.sounds.length, listRowHeight, scrollTop, viewportHeight);
  const rowHeight = viewMode === "grid" ? gridRowHeight : listRowHeight;
  const collectionNames = useMemo(
    () => new Map(library.collections.map((collection) => [collection.id, collection.name])),
    [library.collections],
  );
  const visibleRows = library.sounds.slice(virtual.start, virtual.end);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const update = () => {
      setViewportHeight(element.clientHeight);
      setViewportWidth(element.clientWidth);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [library.sounds.length, viewMode]);

  useEffect(() => {
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [collectionFilter, filter, query, sort, tagFilter, viewMode]);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void getLibrary(query, filter, collectionFilter, tagFilter, sort)
        .then((next) => {
          if (!active) return;
          setLibrary(next);
          setSelectedIds((current) => {
            const visible = new Set(next.sounds.map((item) => item.sound.id));
            const filtered = new Set([...current].filter((id) => visible.has(id)));
            return filtered.size === current.size ? current : filtered;
          });
          setSelectedId((current) => {
            if (current && next.sounds.some((item) => item.sound.id === current)) {
              return current;
            }
            return next.sounds[0]?.sound.id ?? null;
          });
        })
        .catch((reason) => {
          if (active) setMessage(reason instanceof Error ? reason.message : String(reason));
        });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [collectionFilter, desktop, filter, query, refreshTick, sort, tagFilter]);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    const poll = async () => {
      try {
        const next = await getPlaybackState();
        if (active) setPlayback(next);
      } catch {
        // Keep the last state on a transient poll error.
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 180);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [desktop]);

  const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);

  useEffect(() => {
    if (!desktop) return;
    const timer = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(timer);
  }, [desktop, refresh]);

  const runImport = useCallback(async (paths: string[]) => {
    if (!desktop || paths.length === 0) return;
    if (!data.storageReady) {
      setMessage(data.storageError ?? "音乐库不可用");
      return;
    }
    importCancelledRef.current = false;
    setBusy(true);
    setMessage(null);
    setImportProgress({ done: 0, total: paths.length });
    try {
      const result = await importPathsInChunks(
        paths,
        false,
        setImportProgress,
        () => importCancelledRef.current,
      );
      const cancelled = importCancelledRef.current;
      if (cancelled) {
        setMessage(`已取消导入；此前已导入 ${result.imported} 个音频。`);
      } else {
        setMessage(
          result.imported > 0
            ? `导入 ${result.imported} 个音频到音乐库${result.errors.length ? `，${result.errors.length} 个失败` : ""}。`
            : `没有导入新的音频${result.errors.length ? `：${result.errors[0]}` : "。"}`,
        );
      }
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
      setImportProgress(null);
    }
  }, [data.storageError, data.storageReady, desktop, refresh]);

  const handleDroppedPaths = useCallback(async (paths: string[]) => {
    await runImport(paths);
  }, [runImport]);

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload as { type: string; paths?: string[] };
        if (payload.type === "enter" || payload.type === "over") {
          setDragActive(true);
        } else if (payload.type === "leave") {
          setDragActive(false);
        } else if (payload.type === "drop") {
          setDragActive(false);
          const paths = payload.paths ?? [];
          if (paths.length > 0) void handleDroppedPaths(paths);
        }
      })
      .then((dispose) => {
        if (disposed) dispose();
        else unlisten = dispose;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [desktop, handleDroppedPaths]);

  const handleImport = useCallback(async () => {
    if (!desktop || !data.storageReady) {
      setMessage(desktop ? data.storageError ?? "音乐库不可用" : "浏览器预览不支持导入音频。");
      return;
    }
    try {
      const paths = await pickAudioFiles();
      if (paths.length === 0) return;
      await runImport(paths);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [data.storageError, data.storageReady, desktop, runImport]);

  const handleRelocate = useCallback(async () => {
    if (!selected) return;
    try {
      const path = await pickRelocationFile();
      if (!path) return;
      await relocateSound(selected.sound.id, path);
      setMessage("已重新定位并重新解码，分区/标签/槽位保持不变。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected]);

  const handlePlay = useCallback(async () => {
    if (!selected || selected.sound.missing) return;
    try {
      setPlayback(await playSound(selected.sound.id));
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [selected]);

  const handleStop = useCallback(async () => {
    if (!selected) return;
    try {
      setPlayback(await stopSound(selected.sound.id));
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [selected]);

  const handlePlayAll = useCallback(async () => {
    if (!desktop) return;
    const items = library.sounds.filter((item) => !item.sound.missing);
    const first = items[0];
    if (!first) {
      setMessage("没有可播放的素材；先导入音频或换一个筛选条件。");
      return;
    }
    try {
      if (queueCurrent && queueVoice) {
        setPlayback(await stopSound(queueCurrent.sound.id));
      }
      setQueue(items);
      setQueueIndex(0);
      setQueueAutoNext(true);
      setPlayback(await playSound(first.sound.id));
      queueWasPlayingRef.current = true;
      setMessage(`播放队列：${items.length} 个素材。`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [desktop, library.sounds, queueCurrent, queueVoice]);

  const handleQueueAdvance = useCallback(
    async (delta: number, allowWrap = true) => {
      if (!desktop || queue.length === 0 || queueAdvancingRef.current) return;
      queueAdvancingRef.current = true;
      queueWasPlayingRef.current = false;
      try {
        let nextIndex =
          queueIndex < 0 ? (delta < 0 ? queue.length - 1 : 0) : queueIndex + delta;
        if (nextIndex < 0 || nextIndex >= queue.length) {
          if (!allowWrap) {
            if (queueCurrent && queueVoice) {
              setPlayback(await stopSound(queueCurrent.sound.id));
            }
            return;
          }
          nextIndex = (nextIndex + queue.length) % queue.length;
        }
        if (queueCurrent && queueVoice) {
          setPlayback(await stopSound(queueCurrent.sound.id));
        }
        const target = queue[nextIndex];
        if (!target) return;
        const next = await playSound(target.sound.id);
        setPlayback(next);
        setQueueIndex(nextIndex);
        queueWasPlayingRef.current = true;
        announce(`正在播放 ${target.sound.title}，队列 ${nextIndex + 1}/${queue.length}`);
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : String(reason));
      } finally {
        queueAdvancingRef.current = false;
      }
    },
    [announce, desktop, queue, queueCurrent, queueIndex, queueVoice],
  );

  const handleQueueTogglePause = useCallback(async () => {
    if (!queueCurrent || !queueVoice) return;
    try {
      setPlayback(
        queueVoice.paused
          ? await resumeSound(queueCurrent.sound.id)
          : await pauseSound(queueCurrent.sound.id),
      );
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [queueCurrent, queueVoice]);

  const handleQueueStop = useCallback(async () => {
    if (!queueCurrent) return;
    try {
      if (queueVoice) setPlayback(await stopSound(queueCurrent.sound.id));
      queueWasPlayingRef.current = false;
      setQueue([]);
      setQueueIndex(-1);
      setMessage("已停止音乐库队列。");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [queueCurrent, queueVoice]);

  useEffect(() => {
    if (!desktop || queueAdvancingRef.current || !queueCurrent) return;
    if (queueVoice) {
      queueWasPlayingRef.current = true;
      return;
    }
    if (queueWasPlayingRef.current) {
      queueWasPlayingRef.current = false;
      if (queueAutoNext) {
        void handleQueueAdvance(1, false);
      }
    }
  }, [desktop, handleQueueAdvance, queueAutoNext, queueCurrent, queueVoice]);

  const handleAssign = useCallback(async () => {
    if (!selected) return;
    try {
      await assignSoundSlot(selected.sound.id, slotToAssign);
      setMessage(`已分配到槽位 ${String(slotToAssign + 1).padStart(2, "0")}。`);
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected, slotToAssign]);

  const handleRemove = useCallback(async () => {
    if (!selected) return;
    if (!window.confirm(`从音乐库移除“${selected.sound.title}”？原始文件不会被删除。`)) return;
    try {
      await removeSound(selected.sound.id);
      setSelectedId(null);
      setMessage("已从音乐库移除，原始文件保持不变。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected]);

  const handleCreateCollection = useCallback(async () => {
    const name = newCollection.trim();
    if (!name) return;
    setCreatingCollection(true);
    try {
      await createCollection(name);
      setNewCollection("");
      setMessage(`已创建分区“${name}”。`);
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setCreatingCollection(false);
    }
  }, [newCollection, refresh]);

  const handleDeleteCollection = useCallback(async () => {
    if (!collectionFilter || collectionFilter === "unfiled") return;
    const collection = library.collections.find((item) => item.id === collectionFilter);
    if (!collection) return;
    if (!window.confirm(`删除分区“${collection.name}”？素材会回到未分类，不会被删除。`)) return;
    try {
      await deleteCollection(collection.id);
      setCollectionFilter(null);
      setMessage("分区已删除，素材回到未分类。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [collectionFilter, library.collections, refresh]);

  const handleScanDuplicates = useCallback(async () => {
    setScanning(true);
    try {
      const result = await scanDuplicates();
      setMessage(
        result.library.duplicateGroups > 0
          ? `发现 ${result.library.duplicateGroups} 组重复，共 ${result.library.duplicateFiles} 个文件${result.errors.length ? `；${result.errors.length} 个无法读取` : ""}。`
          : `没有发现重复文件${result.errors.length ? `；${result.errors.length} 个无法读取` : ""}。`,
      );
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setScanning(false);
    }
  }, [refresh]);

  const handleResolveDuplicates = useCallback(async () => {
    if (!selected || !selected.duplicateGroup) return;
    if (
      !window.confirm(
        `保留“${selected.sound.title}”，从音乐库移除同内容的其他 ${selected.duplicateCount - 1} 个索引？原始文件不会被删除。`,
      )
    ) {
      return;
    }
    try {
      await resolveDuplicates(selected.sound.id);
      setMessage("已保留当前素材，同内容的其他索引已移除；原文件保持不变。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected]);

  const handleMoveCollection = useCallback(async (collectionId: string) => {
    if (!selected) return;
    try {
      await setSoundCollection(selected.sound.id, collectionId || null);
      setMessage("分区已更新。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected]);

  const handleAddTag = useCallback(async () => {
    if (!selected || !tagDraft.trim()) return;
    const next = [...selected.tags, tagDraft.trim()];
    try {
      await setSoundTags(selected.sound.id, next);
      setTagDraft("");
      setMessage("标签已更新。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected, tagDraft]);

  const handleRemoveTag = useCallback(async (tag: string) => {
    if (!selected) return;
    try {
      await setSoundTags(
        selected.sound.id,
        selected.tags.filter((item) => item !== tag),
      );
      if (tagFilter === tag) setTagFilter(null);
      setMessage("标签已更新。");
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selected, tagFilter]);

  const toggleBatch = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAllVisible = useCallback(() => {
    setSelectedIds((current) => {
      const all = library.sounds.map((item) => item.sound.id);
      const every = all.length > 0 && all.every((id) => current.has(id));
      return every ? new Set() : new Set(all);
    });
  }, [library.sounds]);

  const handleBatchMove = useCallback(async () => {
    if (selectedIds.size === 0) return;
    try {
      await batchMoveSounds([...selectedIds], batchCollection || null);
      setMessage(`已移动 ${selectedIds.size} 个素材。`);
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [batchCollection, refresh, selectedIds]);

  const handleBatchTag = useCallback(async () => {
    const tags = batchTag
      .split(/[,\s，]+/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (selectedIds.size === 0 || tags.length === 0) return;
    try {
      await batchAddTags([...selectedIds], tags);
      setBatchTag("");
      setMessage(`已为 ${selectedIds.size} 个素材添加标签。`);
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [batchTag, refresh, selectedIds]);

  const handleBatchRemove = useCallback(async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`从音乐库移除 ${selectedIds.size} 个素材？原始文件不会被删除。`)) return;
    try {
      await batchRemoveSounds([...selectedIds]);
      setSelectedIds(new Set());
      setMessage(`已移除 ${selectedIds.size} 个素材，原始文件保持不变。`);
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, [refresh, selectedIds]);

  const allVisibleSelected =
    library.sounds.length > 0 &&
    library.sounds.every((item) => selectedIds.has(item.sound.id));

  const empty = library.sounds.length === 0;

  return (
    <div className="page library-page">
      {dragActive ? (
        <div className="drop-overlay" role="status">
          <div className="drop-overlay-card">
            <Icon name="library" size={26} />
            <strong>释放以导入音乐库</strong>
            <span>支持音频文件与文件夹；原文件只被引用，不会复制或修改。</span>
          </div>
        </div>
      ) : null}
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">MUSIC LIBRARY</span>
          <h1>音乐库</h1>
          <p>所有导入过的素材都在这里；搜索、筛选，再决定它属于哪个音效槽位。</p>
        </div>
        <div className="page-header-aside">
          <span className="version-stamp">{library.total} FILES</span>
          <span className="status-stamp">
            <span className="status-dot" />
            LOCAL INDEX
          </span>
        </div>
      </header>

      {!desktop ? (
        <div className="notice-banner is-quiet" role="status">
          <Icon name="info" size={16} />
          <div>
            <strong>浏览器预览不读取本地音乐库</strong>
            <p>这里只检查布局；真实素材索引在桌面应用中使用 SQLite。</p>
          </div>
        </div>
      ) : null}

      {message ? (
        <div className="library-message" role="status">
          <Icon name="info" size={15} />
          <span>{message}</span>
        </div>
      ) : null}

      <div className="library-toolbar">
        <div className="library-search">
          <Icon name="hash" size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题或文件路径…"
            aria-label="搜索音乐库"
          />
          {query ? (
            <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="清除搜索">
              <Icon name="close" size={12} />
            </button>
          ) : null}
        </div>
        <div className="filter-chips" role="group" aria-label="音乐库筛选">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={filter === item.id ? "is-active" : ""}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="library-sort">
          <span>排序</span>
          <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="音乐库排序">
            <option value="recent">最近加入</option>
            <option value="title">标题 A–Z</option>
            <option value="duration">时长</option>
          </select>
        </label>
        <div className="view-toggle" role="group" aria-label="音乐库视图">
          <button
            type="button"
            className={viewMode === "list" ? "is-active" : ""}
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
          >
            列表
          </button>
          <button
            type="button"
            className={viewMode === "table" ? "is-active" : ""}
            aria-pressed={viewMode === "table"}
            onClick={() => setViewMode("table")}
          >
            表格
          </button>
          <button
            type="button"
            className={viewMode === "grid" ? "is-active" : ""}
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
          >
            卡片
          </button>
        </div>
        <button
          type="button"
          className="button button-ghost library-play-all"
          onClick={() => void handlePlayAll()}
          disabled={!desktop || busy || library.sounds.length === 0}
          title="按当前筛选结果连续播放"
        >
          <Icon name="play" size={14} />
          <span>播放全部</span>
        </button>
        <button
          type="button"
          className="button button-primary library-import"
          onClick={() => void handleImport()}
          disabled={!desktop || busy || !data.storageReady}
          title="导入到音乐库"
        >
          <Icon name="plus" size={15} />
          <span>{busy ? "导入中…" : "导入到库"}</span>
        </button>
      </div>

      {importProgress ? (
        <div className="import-progress" role="status" aria-live="polite">
          <span>
            导入 {importProgress.done}/{importProgress.total}
          </span>
          <div className="import-progress-track">
            <i
              style={{
                width: `${Math.round((importProgress.done / Math.max(1, importProgress.total)) * 100)}%`,
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              importCancelledRef.current = true;
            }}
          >
            取消
          </button>
        </div>
      ) : null}

      {queue.length > 0 ? (
        <section className="now-playing library-queue" aria-label="音乐库播放队列">
          <div className="now-playing-head">
            <span className="card-index">QUEUE / 音乐库队列</span>
            <strong>{queueCurrent?.sound.title ?? "队列结束"}</strong>
            <small>
              {queueIndex >= 0 ? queueIndex + 1 : 0} / {queue.length} · 按当前筛选结果顺序播放
            </small>
          </div>
          <div className="now-playing-controls">
            <button
              type="button"
              className="transport-button"
              aria-label="上一首"
              onClick={() => void handleQueueAdvance(-1)}
              disabled={!desktop}
            >
              <Icon name="previous" size={15} />
            </button>
            <button
              type="button"
              className="transport-button is-primary"
              aria-label={queueVoice?.paused ? "继续播放" : "暂停播放"}
              onClick={() => void handleQueueTogglePause()}
              disabled={!desktop || !queueVoice}
            >
              <Icon name={queueVoice?.paused ? "play" : "pause"} size={16} />
            </button>
            <button
              type="button"
              className="transport-button"
              aria-label="下一首"
              onClick={() => void handleQueueAdvance(1)}
              disabled={!desktop}
            >
              <Icon name="next" size={15} />
            </button>
            <button
              type="button"
              className="transport-button"
              aria-label="停止队列"
              onClick={() => void handleQueueStop()}
              disabled={!desktop}
            >
              <Icon name="stop" size={14} />
            </button>
            <label className="auto-next">
              <input
                type="checkbox"
                checked={queueAutoNext}
                onChange={(event) => setQueueAutoNext(event.target.checked)}
              />
              <span>连续播放</span>
            </label>
          </div>
        </section>
      ) : null}

      <div className="collection-bar" role="group" aria-label="音乐库分区">
        <span className="collection-caption">COLLECTIONS</span>
        <button
          type="button"
          className={collectionFilter === null ? "is-active" : ""}
          onClick={() => setCollectionFilter(null)}
        >
          全部
        </button>
        <button
          type="button"
          className={collectionFilter === "unfiled" ? "is-active" : ""}
          onClick={() => setCollectionFilter("unfiled")}
        >
          未分类
        </button>
        {library.collections.map((collection) => (
          <button
            key={collection.id}
            type="button"
            className={collectionFilter === collection.id ? "is-active" : ""}
            onClick={() => setCollectionFilter(collection.id)}
          >
            {collection.name}
            <em>{collection.count}</em>
          </button>
        ))}
        {collectionFilter && collectionFilter !== "unfiled" ? (
          <button
            type="button"
            className="collection-delete"
            onClick={() => void handleDeleteCollection()}
            aria-label="删除当前分区"
          >
            <Icon name="close" size={10} />
          </button>
        ) : null}
        <form
          className="collection-create"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreateCollection();
          }}
        >
          <input
            value={newCollection}
            onChange={(event) => setNewCollection(event.target.value)}
            placeholder="新分区…"
            aria-label="新分区名称"
            maxLength={32}
          />
          <button type="submit" disabled={!newCollection.trim() || creatingCollection} aria-label="创建分区">
            <Icon name="plus" size={12} />
          </button>
        </form>
      </div>

      {library.tags.length > 0 ? (
        <div className="tag-filter-bar" role="group" aria-label="音乐库标签">
          <span className="collection-caption">TAGS</span>
          {library.tags.map((tag) => (
            <button
              key={tag.name}
              type="button"
              className={tagFilter === tag.name ? "is-active" : ""}
              onClick={() => setTagFilter(tagFilter === tag.name ? null : tag.name)}
            >
              #{tag.name}
              <em>{tag.count}</em>
            </button>
          ))}
          {tagFilter ? (
            <button type="button" className="collection-delete" onClick={() => setTagFilter(null)}>
              清除
            </button>
          ) : null}
        </div>
      ) : null}

      {selectedIds.size > 0 ? (
        <div className="batch-bar" role="region" aria-label="批量操作">
          <div className="batch-count">
            <strong>{selectedIds.size}</strong>
            <span>已选</span>
            <button type="button" onClick={toggleAllVisible}>
              {allVisibleSelected ? "取消全选" : "全选可见"}
            </button>
            <button type="button" onClick={() => setSelectedIds(new Set())}>
              清除
            </button>
          </div>
          <div className="batch-actions">
            <select
              value={batchCollection}
              onChange={(event) => setBatchCollection(event.target.value)}
              aria-label="批量移动到分区"
            >
              <option value="">未分类</option>
              {library.collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
            <button type="button" className="button button-ghost" onClick={() => void handleBatchMove()}>
              移动
            </button>
            <form
              className="batch-tag-form"
              onSubmit={(event) => {
                event.preventDefault();
                void handleBatchTag();
              }}
            >
              <input
                value={batchTag}
                onChange={(event) => setBatchTag(event.target.value)}
                placeholder="批量标签，逗号分隔"
                aria-label="批量标签"
              />
              <button type="submit" className="button button-ghost" disabled={!batchTag.trim()}>
                加标签
              </button>
            </form>
            <button type="button" className="button button-ghost batch-remove" onClick={() => void handleBatchRemove()}>
              移除
            </button>
          </div>
        </div>
      ) : null}

      <div className="library-stats">
        <span>{library.total} 个素材</span>
        <span>{library.assigned} 个已分配</span>
        <span>{library.unassigned} 个未分配</span>
        <span className={library.missing > 0 ? "has-warning" : ""}>{library.missing} 个缺失</span>
        <span className={library.duplicateFiles > 0 ? "has-warning" : ""}>
          {library.duplicateGroups} 组重复 / {library.duplicateFiles} 个文件
        </span>
        <button
          type="button"
          className="stats-action"
          onClick={() => void handleScanDuplicates()}
          disabled={!desktop || scanning}
        >
          {scanning ? "扫描中…" : "扫描重复"}
        </button>
        <button
          type="button"
          className="stats-action"
          onClick={() => {
            refresh();
            setMessage("已刷新素材文件状态。");
          }}
          disabled={!desktop}
        >
          检查文件
        </button>
      </div>

      <div className="library-layout">
        <section className="library-list" aria-label="音乐库素材">
          {empty ? (
            <div className="library-empty">
              <span className="library-empty-mark"><Icon name="library" size={24} /></span>
              <h2>{query || filter !== "all" ? "没有匹配的素材" : "音乐库还是空的"}</h2>
              <p>{query || filter !== "all" ? "换一个关键词或筛选条件。" : "导入本地音频；文件只被引用，不会复制到应用目录。"}</p>
              {!query && filter === "all" ? (
                <button type="button" className="button button-ghost" onClick={() => void handleImport()} disabled={!desktop || busy}>
                  选择音频文件
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {viewMode === "table" ? (
                <div className="library-table-head" aria-hidden="true">
                  <span />
                  <span>标题</span>
                  <span>时长</span>
                  <span>格式</span>
                  <span>分区</span>
                  <span>标签</span>
                  <span>槽位</span>
                </div>
              ) : null}
              <div
                className={`library-viewport ${viewMode}`}
                ref={viewportRef}
                style={
                  library.sounds.length <= 8
                    ? {
                        height: Math.max(
                          180,
                          (viewMode === "grid" ? gridRows : library.sounds.length) * rowHeight,
                        ),
                      }
                    : undefined
                }
                onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
              >
                <div
                  className="library-virtual-spacer"
                  style={{ height: virtual.totalHeight }}
                >
                  {viewMode === "grid"
                    ? Array.from({ length: virtual.end - virtual.start }, (_, offset) => {
                        const row = virtual.start + offset;
                        const rowStart = row * columns;
                        const rowItems = library.sounds.slice(rowStart, rowStart + columns);
                        return (
                          <div
                            key={row}
                            className="library-grid-virtual-row"
                            style={{
                              top: row * gridRowHeight,
                              height: gridRowHeight - 10,
                            }}
                          >
                            <div
                              className="library-card-grid"
                              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                            >
                              {rowItems.map((item) => (
                                <LibraryCard
                                  key={item.sound.id}
                                  item={item}
                                  collectionName={item.collectionId ? collectionNames.get(item.collectionId) ?? "未分类" : "未分类"}
                                  selected={item.sound.id === selectedId}
                                  batchSelected={selectedIds.has(item.sound.id)}
                                  active={Boolean(playback?.voices.some((voice) => voice.soundId === item.sound.id))}
                                  onSelect={() => setSelectedId(item.sound.id)}
                                  onToggleBatch={() => toggleBatch(item.sound.id)}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })
                    : visibleRows.map((item, index) => (
                        <div
                          key={item.sound.id}
                          className="library-virtual-row"
                          style={{
                            top: (virtual.start + index) * rowHeight,
                            height: rowHeight,
                          }}
                        >
                          {viewMode === "table" ? (
                            <LibraryTableRow
                              item={item}
                              collectionName={item.collectionId ? collectionNames.get(item.collectionId) ?? "未分类" : "未分类"}
                              selected={item.sound.id === selectedId}
                              batchSelected={selectedIds.has(item.sound.id)}
                              active={Boolean(playback?.voices.some((voice) => voice.soundId === item.sound.id))}
                              onSelect={() => setSelectedId(item.sound.id)}
                              onToggleBatch={() => toggleBatch(item.sound.id)}
                            />
                          ) : (
                            <LibraryRow
                              item={item}
                              selected={item.sound.id === selectedId}
                              batchSelected={selectedIds.has(item.sound.id)}
                              active={Boolean(playback?.voices.some((voice) => voice.soundId === item.sound.id))}
                              onSelect={() => setSelectedId(item.sound.id)}
                              onToggleBatch={() => toggleBatch(item.sound.id)}
                            />
                          )}
                        </div>
                      ))}
                </div>
              </div>
            </>
          )}
        </section>

        <aside className="library-inspector">
          {selected ? (
            <>
              <section className="panel library-detail">
                <div className="panel-head">
                  <div>
                    <span className="card-index">INSPECTOR / {selected.assignedSlot !== null ? `PAD ${String(selected.assignedSlot + 1).padStart(2, "0")}` : "UNASSIGNED"}</span>
                    <h2 title={selected.sound.title}>{selected.sound.title}</h2>
                  </div>
                  <Icon name="overview" size={18} />
                </div>
                <div className="detail-wave" aria-hidden="true">
                  {waveform(selected.sound.peaks).map((peak, index) => (
                    <span key={index} style={{ height: `${Math.max(5, peak * 100)}%` }} />
                  ))}
                </div>
                <dl className="data-list library-meta">
                  <div><dt>时长</dt><dd>{formatDuration(selected.sound.durationMs)}</dd></div>
                  <div><dt>格式</dt><dd>{formatRate(selected.sound.sampleRate)} · {formatChannels(selected.sound.channels)}</dd></div>
                  <div><dt>加入时间</dt><dd>{formatUnixDate(selected.sound.addedAt)}</dd></div>
                  <div><dt>状态</dt><dd>{selected.sound.missing ? "文件缺失" : "文件可用"}</dd></div>
                </dl>
                <div className="library-path">
                  <span className="tiny-label">SOURCE PATH</span>
                  <code title={selected.sound.path}>{selected.sound.path}</code>
                </div>
                {selected.duplicateGroup ? (
                  <div className="duplicate-notice">
                    <Icon name="hash" size={15} />
                    <div>
                      <strong>内容重复：{selected.duplicateCount} 个索引</strong>
                      <span>只删除音乐库索引/槽位引用，不删除任何原始文件。</span>
                    </div>
                    <button type="button" className="button button-ghost" onClick={() => void handleResolveDuplicates()}>
                      保留此文件
                    </button>
                  </div>
                ) : null}
                <div className="library-tags">
                  <span className="tiny-label">TAGS</span>
                  <div className="library-tag-list">
                    {selected.tags.length === 0 ? <span className="library-tag-empty">未添加标签</span> : null}
                    {selected.tags.map((tag) => (
                      <span key={tag} className="library-tag">
                        #{tag}
                        <button
                          type="button"
                          onClick={() => void handleRemoveTag(tag)}
                          aria-label={`移除标签 ${tag}`}
                        >
                          <Icon name="close" size={9} />
                        </button>
                      </span>
                    ))}
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleAddTag();
                      }}
                    >
                      <input
                        value={tagDraft}
                        onChange={(event) => setTagDraft(event.target.value)}
                        placeholder="添加标签…"
                        maxLength={32}
                        aria-label="添加标签"
                      />
                    </form>
                  </div>
                </div>
                <div className="library-detail-actions">
                  {selected.sound.missing ? (
                    <button type="button" className="button button-primary" onClick={() => void handleRelocate()}>
                      <Icon name="folder" size={14} />
                      重新定位
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => void (activeVoice ? handleStop() : handlePlay())}
                      disabled={selected.sound.missing}
                    >
                      <Icon name={activeVoice ? "stop" : "overview"} size={14} />
                      {activeVoice ? "停止预览" : "播放预览"}
                    </button>
                  )}
                  <button type="button" className="button button-ghost" onClick={() => void handleRemove()}>
                    从库移除
                  </button>
                </div>
              </section>

              <section className="panel library-assign">
                <div className="panel-head">
                  <div>
                    <span className="card-index">ROUTE TO SOUNDBOARD</span>
                    <h2>分配到槽位</h2>
                  </div>
                  <Icon name="soundboard" size={18} />
                </div>
                <p className="panel-copy">同一个音效只保留一个槽位；分配后会替换原槽位。</p>
                <label className="collection-select">
                  <span>分区</span>
                  <select
                    value={selected.collectionId ?? ""}
                    onChange={(event) => void handleMoveCollection(event.target.value)}
                  >
                    <option value="">未分类</option>
                    {library.collections.map((collection) => (
                      <option key={collection.id} value={collection.id}>
                        {collection.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="assign-row">
                  <select
                    value={slotToAssign}
                    onChange={(event) => setSlotToAssign(Number(event.target.value))}
                    aria-label="目标音效槽位"
                  >
                    {Array.from({ length: 16 }, (_, index) => (
                      <option key={index} value={index}>
                        槽位 {String(index + 1).padStart(2, "0")} · {String.fromCharCode(65 + index)}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="button button-primary" onClick={() => void handleAssign()}>
                    绑定
                  </button>
                </div>
                {selected.assignedSlot !== null ? (
                  <p className="panel-note">当前在槽位 {String(selected.assignedSlot + 1).padStart(2, "0")}。</p>
                ) : null}
              </section>
            </>
          ) : (
            <section className="panel library-empty-inspector">
              <Icon name="info" size={18} />
              <p>选择左侧素材查看详情、预览或分配到播放槽位。</p>
            </section>
          )}
        </aside>
      </div>

      <footer className="page-foot">
        <span>聆境 Auralis · 本地音乐库</span>
        <span>PATH REFERENCES ONLY / NO FILE COPIES</span>
      </footer>
    </div>
  );
}

function LibraryRow({
  item,
  selected,
  batchSelected,
  active,
  onSelect,
  onToggleBatch,
}: {
  item: LibrarySoundView;
  selected: boolean;
  batchSelected: boolean;
  active: boolean;
  onSelect: () => void;
  onToggleBatch: () => void;
}) {
  const peaks = waveform(item.sound.peaks);
  return (
    <div
      className={`library-row ${selected ? "is-selected" : ""} ${batchSelected ? "is-batch-selected" : ""} ${active ? "is-active" : ""} ${item.sound.missing ? "is-missing" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <label className="library-row-check" onClick={(event) => event.stopPropagation()}>
        <input
          type="checkbox"
          checked={batchSelected}
          onChange={onToggleBatch}
          aria-label={`选择 ${item.sound.title}`}
        />
      </label>
      <span className="library-row-wave" aria-hidden="true">
        {peaks.map((peak, index) => (
          <span key={index} style={{ height: `${Math.max(4, peak * 100)}%` }} />
        ))}
      </span>
      <span className="library-row-copy">
        <strong title={item.sound.title}>{item.sound.title}</strong>
        <small>{formatDuration(item.sound.durationMs)} · {formatRate(item.sound.sampleRate)}</small>
      </span>
      {item.duplicateGroup ? <span className="duplicate-badge">重复</span> : null}
      <span className={`library-row-slot ${item.assignedSlot === null ? "is-unassigned" : ""}`}>
        {item.assignedSlot === null ? "未分配" : `PAD ${String(item.assignedSlot + 1).padStart(2, "0")}`}
      </span>
      {active ? <span className="library-row-live" aria-label="正在播放" /> : null}
    </div>
  );
}

function LibraryTableRow({
  item,
  collectionName,
  selected,
  batchSelected,
  active,
  onSelect,
  onToggleBatch,
}: {
  item: LibrarySoundView;
  collectionName: string;
  selected: boolean;
  batchSelected: boolean;
  active: boolean;
  onSelect: () => void;
  onToggleBatch: () => void;
}) {
  return (
    <div
      className={`library-table-row ${selected ? "is-selected" : ""} ${batchSelected ? "is-batch-selected" : ""} ${active ? "is-active" : ""} ${item.sound.missing ? "is-missing" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <label className="library-row-check" onClick={(event) => event.stopPropagation()}>
        <input
          type="checkbox"
          checked={batchSelected}
          onChange={onToggleBatch}
          aria-label={`选择 ${item.sound.title}`}
        />
      </label>
      <span className="library-table-title" title={item.sound.path}>
        <strong>
          {item.sound.title}
          {item.duplicateGroup ? <em className="duplicate-badge">重复</em> : null}
        </strong>
        <small>{item.sound.missing ? "文件缺失" : item.sound.path}</small>
      </span>
      <span className="library-table-meta">{formatDuration(item.sound.durationMs)}</span>
      <span className="library-table-meta">{formatRate(item.sound.sampleRate)}</span>
      <span className="library-table-meta library-table-collection">{collectionName}</span>
      <span className="library-table-tags">
        {item.tags.length > 0 ? item.tags.slice(0, 2).map((tag) => `#${tag}`).join(" ") : "—"}
      </span>
      <span className={`library-row-slot ${item.assignedSlot === null ? "is-unassigned" : ""}`}>
        {item.assignedSlot === null ? "—" : `PAD ${String(item.assignedSlot + 1).padStart(2, "0")}`}
      </span>
    </div>
  );
}

function LibraryCard({
  item,
  collectionName,
  selected,
  batchSelected,
  active,
  onSelect,
  onToggleBatch,
}: {
  item: LibrarySoundView;
  collectionName: string;
  selected: boolean;
  batchSelected: boolean;
  active: boolean;
  onSelect: () => void;
  onToggleBatch: () => void;
}) {
  const peaks = waveform(item.sound.peaks).slice(0, 28);
  return (
    <div
      className={`library-card ${selected ? "is-selected" : ""} ${batchSelected ? "is-batch-selected" : ""} ${active ? "is-active" : ""} ${item.sound.missing ? "is-missing" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="library-card-top">
        <label className="library-row-check" onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            checked={batchSelected}
            onChange={onToggleBatch}
            aria-label={`选择 ${item.sound.title}`}
          />
        </label>
        {item.duplicateGroup ? <span className="duplicate-badge">重复</span> : null}
        <span className={`library-row-slot ${item.assignedSlot === null ? "is-unassigned" : ""}`}>
          {item.assignedSlot === null ? "未分配" : `PAD ${String(item.assignedSlot + 1).padStart(2, "0")}`}
        </span>
        {active ? <span className="library-row-live" aria-label="正在播放" /> : null}
      </div>
      <span className="library-card-wave" aria-hidden="true">
        {peaks.map((peak, index) => (
          <span key={index} style={{ height: `${Math.max(4, peak * 100)}%` }} />
        ))}
      </span>
      <strong className="library-card-title" title={item.sound.title}>
        {item.sound.title}
      </strong>
      <small className="library-card-meta">
        {formatDuration(item.sound.durationMs)} · {formatRate(item.sound.sampleRate)}
        {item.sound.missing ? " · 文件缺失" : ""}
      </small>
      <div className="library-card-foot">
        <span>{collectionName}</span>
        <span>{item.tags.length > 0 ? `#${item.tags[0]}` : "—"}</span>
      </div>
    </div>
  );
}
