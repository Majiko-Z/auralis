import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  BootstrapPayload,
  LibrarySoundView,
  LibraryView,
  PlaybackState,
} from "../types";
import {
  assignSoundSlot,
  createCollection,
  deleteCollection,
  getLibrary,
  getPlaybackState,
  importAudio,
  isDesktopRuntime,
  pickAudioFiles,
  playSound,
  removeSound,
  setSoundCollection,
  setSoundTags,
  stopSound,
} from "../api";
import { formatUnixDate } from "../lib/format";
import { Icon } from "../components/Icon";

const FILTERS = [
  { id: "all", label: "全部" },
  { id: "unassigned", label: "未分配" },
  { id: "assigned", label: "已分配" },
  { id: "missing", label: "文件缺失" },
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
  const [newCollection, setNewCollection] = useState("");
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const selected = useMemo(
    () => library.sounds.find((item) => item.sound.id === selectedId) ?? null,
    [library.sounds, selectedId],
  );
  const activeVoice = selected
    ? playback?.voices.find((voice) => voice.soundId === selected.sound.id)
    : undefined;

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void getLibrary(query, filter, collectionFilter, tagFilter)
        .then((next) => {
          if (!active) return;
          setLibrary(next);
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
  }, [collectionFilter, desktop, filter, query, refreshTick, tagFilter]);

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

  const handleImport = useCallback(async () => {
    if (!desktop || !data.storageReady) {
      setMessage(desktop ? data.storageError ?? "媒体库不可用" : "浏览器预览不支持导入音频。");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const paths = await pickAudioFiles();
      if (paths.length === 0) return;
      const result = await importAudio(paths, false);
      setMessage(
        result.imported > 0
          ? `已导入 ${result.imported} 个音频到媒体库${result.errors.length ? `，${result.errors.length} 个失败` : ""}。`
          : "没有导入新的音频。",
      );
      refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }, [data.storageError, data.storageReady, desktop, refresh]);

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
    if (!window.confirm(`从媒体库移除“${selected.sound.title}”？原始文件不会被删除。`)) return;
    try {
      await removeSound(selected.sound.id);
      setSelectedId(null);
      setMessage("已从媒体库移除，原始文件保持不变。");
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

  const empty = library.sounds.length === 0;

  return (
    <div className="page library-page">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">M2 · MEDIA LIBRARY</span>
          <h1>媒体库</h1>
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
            <strong>浏览器预览不读取本地媒体库</strong>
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
            aria-label="搜索媒体库"
          />
          {query ? (
            <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="清除搜索">
              <Icon name="close" size={12} />
            </button>
          ) : null}
        </div>
        <div className="filter-chips" role="group" aria-label="媒体库筛选">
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
        <button
          type="button"
          className="button button-primary library-import"
          onClick={() => void handleImport()}
          disabled={!desktop || busy || !data.storageReady}
        >
          <Icon name="plus" size={15} />
          {busy ? "导入中…" : "导入到库"}
        </button>
      </div>

      <div className="collection-bar" role="group" aria-label="媒体库分区">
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
        <div className="tag-filter-bar" role="group" aria-label="媒体库标签">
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

      <div className="library-stats">
        <span>{library.total} 个素材</span>
        <span>{library.assigned} 个已分配</span>
        <span>{library.unassigned} 个未分配</span>
        <span className={library.missing > 0 ? "has-warning" : ""}>{library.missing} 个缺失</span>
      </div>

      <div className="library-layout">
        <section className="library-list" aria-label="媒体库素材">
          {empty ? (
            <div className="library-empty">
              <span className="library-empty-mark"><Icon name="library" size={24} /></span>
              <h2>{query || filter !== "all" ? "没有匹配的素材" : "媒体库还是空的"}</h2>
              <p>{query || filter !== "all" ? "换一个关键词或筛选条件。" : "导入本地音频；文件只被引用，不会复制到应用目录。"}</p>
              {!query && filter === "all" ? (
                <button type="button" className="button button-ghost" onClick={() => void handleImport()} disabled={!desktop || busy}>
                  选择音频文件
                </button>
              ) : null}
            </div>
          ) : (
            library.sounds.map((item) => (
              <LibraryRow
                key={item.sound.id}
                item={item}
                selected={item.sound.id === selectedId}
                active={Boolean(playback?.voices.some((voice) => voice.soundId === item.sound.id))}
                onSelect={() => setSelectedId(item.sound.id)}
              />
            ))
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
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => void (activeVoice ? handleStop() : handlePlay())}
                    disabled={selected.sound.missing}
                  >
                    <Icon name={activeVoice ? "stop" : "overview"} size={14} />
                    {activeVoice ? "停止预览" : "播放预览"}
                  </button>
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
              <p>选择左侧素材查看详情、预览或分配到音效板。</p>
            </section>
          )}
        </aside>
      </div>

      <footer className="page-foot">
        <span>聆境 Auralis · M2 媒体库垂直切片</span>
        <span>PATH REFERENCES ONLY / NO FILE COPIES</span>
      </footer>
    </div>
  );
}

function LibraryRow({
  item,
  selected,
  active,
  onSelect,
}: {
  item: LibrarySoundView;
  selected: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  const peaks = waveform(item.sound.peaks);
  return (
    <button
      type="button"
      className={`library-row ${selected ? "is-selected" : ""} ${active ? "is-active" : ""} ${item.sound.missing ? "is-missing" : ""}`}
      onClick={onSelect}
    >
      <span className="library-row-wave" aria-hidden="true">
        {peaks.map((peak, index) => (
          <span key={index} style={{ height: `${Math.max(4, peak * 100)}%` }} />
        ))}
      </span>
      <span className="library-row-copy">
        <strong title={item.sound.title}>{item.sound.title}</strong>
        <small>{formatDuration(item.sound.durationMs)} · {formatRate(item.sound.sampleRate)}</small>
      </span>
      <span className={`library-row-slot ${item.assignedSlot === null ? "is-unassigned" : ""}`}>
        {item.assignedSlot === null ? "未分配" : `PAD ${String(item.assignedSlot + 1).padStart(2, "0")}`}
      </span>
      {active ? <span className="library-row-live" aria-label="正在播放" /> : null}
    </button>
  );
}
