# 聆境 · Auralis — 系统架构

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.1（规划基线） |
| 日期 | 2026-10-25 |
| 状态 | 可实施草案；M0 真机原型后更新 |
| 关联 | [PRD](00-product-brief.md) · [技术选型](01-technology-selection.md) · [UI 设计](03-ui-design.md) · [里程碑](04-roadmap.md) |

---

## 1. 架构目标

1. **实时音频不被 UI 阻塞**：音频回调只做确定性的 DSP 与缓冲读写，所有慢操作在别的线程/进程完成。
2. **单机、可解释、可恢复**：数据、缓存、路由和错误都在用户机器上闭环；设备丢失、文件移动、解码失败都有明确恢复路径。
3. **模块边界可测试**：音频图不依赖 Tauri；媒体库不依赖 UI；采集源与输出端可替换。
4. **为多输出和采集留出正确抽象**：首版可以只实现一个物理输出 + 一个虚拟输出，但底层不写死“单设备”。
5. **安全默认**：最小 Tauri 权限、不执行任意命令行、不采集未选择的来源、不默认联网。

### 质量属性排序

```text
音频稳定性 > 低延迟 > 数据不丢失 > 易用性 > 视觉表现 > 安装体积
```

当指标冲突时，优先保证音频线程和用户数据安全；UI 帧率可以降级，音频不能。

---

## 2. 系统上下文

```mermaid
flowchart LR
    User[用户] -->|快捷键 / 点击| UI[WebView2 界面]
    UI <-->|Tauri commands / events| Core[Tauri 主进程<br/>应用编排]
    Core --> DB[(SQLite 媒体库)]
    Core --> Engine[音频引擎<br/>图 / 混音 / 路由]
    Core --> Media[媒体流水线<br/>探测 / 解码 / 波形]
    Media --> Decoder[核心解码<br/>Symphonia]
    Media -. 可选 .-> CodecHost[扩展解码宿主<br/>FFmpeg LGPL]
    Engine --> Speaker[物理输出<br/>扬声器 / 耳机]
    Engine --> Virtual[虚拟音频线渲染端<br/>VB-CABLE / VoiceMeeter]
    Mic[麦克风] --> Engine
    Apps[其他应用播放流] -->|系统 / 应用回环| Engine
    Library[(本地音视频文件)] --> Media
    Config[(设置 / 缓存)] --> Core
```

### 运行实体

| 实体 | 形态 | 职责 |
| --- | --- | --- |
| 主进程 | Rust / Tauri | 窗口、命令、状态、音频引擎、媒体库、生命周期 |
| WebView2 | 系统组件 | UI 渲染，不直接访问音频设备或任意文件 |
| 解码宿主 | 可选子进程 | 隔离的 FFmpeg 转码/解码，输出 PCM 到缓存或管道 |
| SQLite | 嵌入式库 | 媒体元数据、分区、标签、槽位、配置 |

> 不使用本地 HTTP 服务、不常驻后台云端连接；Tauri IPC 是唯一的前后端通道。

---

## 3. 进程与线程模型

```mermaid
flowchart TB
    subgraph MainProcess[主进程]
        TauriMain[Tauri 主线程<br/>窗口与生命周期]
        Tokio[Tokio 控制面<br/>命令 / 扫描调度]
        DBActor[DB Actor<br/>单写线程]
        DecodePool[解码线程池<br/>2–4 线程，低优先级]
        AudioControl[音频控制线程<br/>图变更 / 设备重绑]
        RenderMain[主输出渲染线程<br/>MMCSS Pro Audio]
        RenderAux[副输出渲染线程<br/>时钟漂移补偿]
        Capture[采集线程<br/>系统 / 应用 / 麦克风]
        Watch[文件监视线程]
        Waveform[波形 / 缩略图工作线程]
    end
    subgraph WebView[WebView2 进程]
        React[React UI]
    end
    subgraph Codec[可选解码宿主进程]
        FFmpeg[FFmpeg 解码]
    end

    React <-->|IPC| TauriMain
    TauriMain <--> Tokio
    Tokio <--> DBActor
    Tokio <--> AudioControl
    Tokio <--> DecodePool
    DecodePool <--> Codec
    DecodePool --> Waveform
    AudioControl --> RenderMain
    AudioControl --> RenderAux
    Capture --> RenderMain
    Watch --> Tokio
    RenderMain --> Speaker[物理端点]
    RenderAux --> Virtual[虚拟端点]
```

| 线程/进程 | 优先级 | 允许做的事 | 严格禁止 |
| --- | --- | --- | --- |
| Tauri 主线程 | 正常 | 窗口、菜单、插件生命周期 | 文件解码、DB 查询、等待音频设备 |
| Tokio 控制面 | 正常 | 命令校验、任务编排、事件分发 | 长时间 CPU 工作、持有音频锁 |
| DB Actor | 低于正常 | 事务、查询、迁移 | 被音频线程等待；执行解码 |
| 解码线程池 | 低于正常 | Symphonia/缓存、重采样、波形计算 | 与实时回调共享可变状态 |
| 音频控制线程 | 高 | 建图、设备打开、路由切换 | 在音频回调中调用 COM 初始化/文件 I/O |
| 主输出线程 | 最高（MMCSS） | 拉取/渲染音频、写 WASAPI | 分配内存、加锁、日志、IPC、文件 I/O |
| 副输出线程 | 最高（MMCSS） | 消费副输出环形缓冲、漂移补偿 | 改变主图状态 |
| 采集线程 | 高 | 读取 WASAPI 捕获、格式转换、推入环形缓冲 | 阻塞 UI、重解码 |
| 文件监视线程 | 低 | 接收 OS 事件、去抖 | 直接写数据库 |
| 解码宿主 | 低 | 解码不可信文件 | 访问用户库、网络、任意文件 |

### 3.1 COM 和线程

- WASAPI 相关线程在进入前调用 `initialize_mta()`；COM 对象只在创建它的线程使用，或按 `wasapi` 的 `Send`/`Sync` 约束安全转移。
- 每个音频线程自行创建/初始化所需 COM 客户端，不从 UI 线程传递 COM 指针。
- Tauri 命令不直接触碰 `AudioClient`，只向音频控制线程发送类型化命令并异步等待回执。
- 设备通知回调只发送轻量信号；真正的重绑在音频控制线程执行。

### 3.2 实时线程纪律

- 所有缓冲在启动时预分配；回调中不调用 `Vec::push`、`format!`、`println!`、文件 API、锁。
- 命令通过有界 SPSC/MPSC 环形通道传递；队列满时丢弃“可丢”的电平更新，绝不阻塞音频。
- 状态以原子量回传给 UI：电平、播放位置、活跃 voice 数、欠载计数、设备状态。
- 音频线程入口包裹 `catch_unwind`；发生 panic 时停止该路输出、记录错误、通知 UI，不拖垮应用。为此 release profile 保留 `panic = "unwind"`（体积略增，换取可恢复性）。
- 所有 `unsafe` 集中在 `crates/auralis-audio`，每个块写明不变量；启用 `#![deny(unsafe_op_in_unsafe_fn)]`。

---

## 4. 代码结构

```text
auralis/
├─ src/                             # React
│  ├─ app/                          # 路由、Providers、应用壳
│  ├─ features/
│  │  ├─ soundboard/
│  │  ├─ library/
│  │  ├─ routing/
│  │  ├─ capture/
│  │  ├─ settings/
│  │  └─ onboarding/
│  ├─ components/                   # 设计系统组件
│  ├─ lib/                          # IPC 客户端、生成类型、工具
│  ├─ stores/                       # Zustand
│  └─ styles/                       # tokens.css、全局样式
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs
│  │  ├─ commands/                  # 薄命令层，仅校验与转发
│  │  ├─ state.rs
│  │  └─ events.rs
│  ├─ capabilities/
│  └─ tauri.conf.json
├─ crates/
│  ├─ auralis-audio/                # 音频图、WASAPI 后端、时钟、限幅
│  ├─ auralis-media/                # 探测、解码、转码缓存、波形
│  ├─ auralis-library/              # SQLite、扫描、标签、FTS
│  ├─ auralis-ipc/                  # DTO、错误、事件 schema
│  └─ auralis-codec-host/           # 可选解码宿主（后续）
├─ codec-pack/                      # FFmpeg 最小 LGPL 构建资源（后续）
├─ design/
├─ docs/
├─ tests/
│  ├─ audio/                        # 离线图测试与音频黄金文件
│  ├─ fixtures/                     # 合法/损坏媒体样本
│  └─ e2e/
└─ Cargo.toml                       # workspace
```

**依赖方向**

```text
auralis-ipc  ←  auralis-library
     ↑        ←  auralis-media
     ↑        ←  auralis-audio（只依赖基础类型，不依赖 Tauri）
     ↑        ←  src-tauri / UI
```

`auralis-audio` 不依赖 Tauri、WinRT UI 或数据库，可用离线测试完全驱动。

---

## 5. 音频图

### 5.1 节点模型

```mermaid
flowchart LR
    Voice[Sound Voice 1..N] --> Strip1[源通道条<br/>增益 / 声像 / 静音]
    Mic[麦克风源] --> Strip2[源通道条]
    AppA[应用 A 采集] --> Strip3[源通道条]
    AppB[应用 B 采集] --> Strip4[源通道条]
    System[系统回环] --> Strip5[源通道条]
    Strip1 --> MainBus[主总线<br/>用户监听]
    Strip1 --> VoiceBus[语音总线<br/>虚拟麦克风]
    Strip2 --> MainBus
    Strip2 --> VoiceBus
    Strip3 --> MainBus
    Strip3 --> VoiceBus
    Strip4 --> MainBus
    Strip5 --> MainBus
    MainBus --> Limiter1[安全限幅] --> OutMain[物理输出]
    VoiceBus --> Limiter2[安全限幅] --> OutVoice[虚拟输出]
```

- **Source**：可播放对象或采集流。每个 Source 有独立的通道条（增益、静音、可选声像）。
- **Voice**：一次音效播放实例，包含音效 ID、读取位置、循环、淡化、播放策略。最多默认 32 路，可配置。
- **Bus**：主总线（给自己听）和语音总线（给别人听）是首版两条默认总线。总线负责求和、增益与安全限幅，不承担解码。
- **Send**：Source → Bus 的发送矩阵。默认音效同时发送到两条总线；麦克风默认只发送到语音总线，避免自听回声；应用采集默认只发送到主总线，可按需打开。
- **Output**：物理端点或虚拟端点。首版最多两个输出，端点选择持久化。每个输出有独立音量、静音、延迟补偿和设备状态。

> UI 用“主输出 / 虚拟麦克风”两列表达发送矩阵，比暴露任意图节点更容易理解；内部保留 N×M 发送矩阵的数据结构。

### 5.2 渲染与分发

主输出线程是**主时钟**：

1. 等待 WASAPI 渲染事件。
2. 计算本次可写的帧数。
3. 为所有活跃 Voice 渲染样本（48 kHz f32）；采集源以环形缓冲提供样本。
4. 每个 Source 的样本按发送增益累加到各 Bus。
5. Bus 做增益、限幅、电平统计。
6. 主 Bus 样本写入主输出 WASAPI 缓冲。
7. 同时将语音 Bus 样本写入副输出环形缓冲；副输出线程消费并写虚拟端点。
8. 更新原子状态（播放位置、电平、欠载、活跃 Voice 数），供 UI 以 20 Hz 轮询/事件读取。

**为什么主线程同时渲染两条总线**：Voice 的读取位置只能被推进一次；如果在两个输出线程各自渲染，会产生状态竞争或双倍解码。主线程统一推进音乐时间，副输出只消费副本，是简单且可验证的方案。

### 5.3 副输出时钟漂移

两个 WASAPI 端点的硬件时钟独立，长时间必然漂移。策略：

1. 副输出使用环形缓冲，目标水位 40 ms（范围 20–120 ms）。
2. 当水位偏离目标超过阈值时，通过异步重采样（rubato）做极小的速率调整（±50–200 ppm），而不是丢帧/插帧；调整需平滑，避免音高突变。
3. 若漂移超过安全阈值（例如 500 ms），执行一次可闻但短暂的重新同步，并记录诊断事件。
4. 主输出设备变化时，重建引擎；副输出可保留但重新握手。

M0 必须验证该策略在“扬声器 + VB-CABLE 连续 2 小时”下无爆音、无明显音高变化。

### 5.4 播放策略与低延迟

- **播放模式**：`one-shot`（停止上一个同槽实例）、`overlap`（叠加）、`restart`（从头）、`loop`（循环）。默认由槽位配置决定。
- **起播流程**：
  1. UI/热键发送 `trigger(media_id | pad_id, velocity)`。
  2. 控制线程检查预热缓存；命中则立即创建 Voice，等待下一个音频块边界开始。
  3. 未命中时提交解码任务，UI 显示“准备中”；解码完成后从缓存起播，避免在主线程解码。
  4. 起播时应用配置的淡入与裁剪；采样级精确对齐，避免爆音。
- **预热缓存**：默认对音效板当前页、收藏和最近 50 个音效预解码前 3 秒（或整段小于 3 秒的素材），LRU 上限 64 MB。用户可在设置中调整，关闭后以解码延迟换取内存。
- **安全限幅**：零延迟软拐点限幅；当多路叠加接近 0 dBFS 时自动压低，防止刺耳削波。UI 显示主输出峰值与提示，不静默改变用户音量。

### 5.5 缓冲参数基线

| 参数 | 基线 | 可调范围 | 备注 |
| --- | --- | --- | --- |
| 引擎采样率 | 48 kHz | 固定（首版） | 源在装入时重采样，简化实时路径 |
| 样本格式 | f32，立体声 | 固定 | 多声道在源端下混 |
| WASAPI 周期 | 设备允许的最小周期附近，目标 10 ms | 由设备决定 | 共享模式，事件驱动 |
| 应用安全缓冲 | 20 ms | 10–100 ms | “低延迟/稳定”档位 |
| 预热起点 | 20 ms | — | 避免首块欠载 |
| 副输出目标水位 | 40 ms | 20–120 ms | 漂移补偿 |

> 数字是目标而非承诺；M0 用硬件回环测量后冻结默认值，并在设置中提供“低延迟 / 平衡 / 稳定”三档。

---

## 6. 启动与数据流

### 6.1 冷启动

```mermaid
sequenceDiagram
    participant OS as Windows
    participant App as Tauri 主进程
    participant DB as SQLite
    participant Audio as 音频控制线程
    participant UI as WebView2
    OS->>App: 启动
    App->>DB: 打开/迁移数据库（异步）
    App->>Audio: 枚举输出，打开上次默认设备
    App->>UI: 创建窗口，返回轻量启动状态
    UI->>App: 请求若干首页数据
    App->>DB: 查询音效板/最近素材
    DB-->>App: 结果
    App-->>UI: 渲染首屏
    Audio-->>App: 设备就绪 / 失败
    App-->>UI: 引擎状态事件
```

- 启动关键路径 **不等待** 全库扫描、波形生成或扩展包检测。
- UI 首屏使用骨架屏；音频设备初始化与数据库加载并行。
- 未恢复默认设备时，退回系统默认输出并提示。

### 6.2 触发一次音效

```mermaid
sequenceDiagram
    participant Key as 全局热键
    participant App as 主进程
    participant Decode as 解码池
    participant Audio as 音频线程
    participant UI as UI
    Key->>App: Ctrl+Shift+1
    App->>Audio: trigger(pad_id)
    alt 预热缓存命中
        Audio->>Audio: 创建 Voice，下一块起播
    else 未命中
        Audio-->>App: 需要解码
        App->>Decode: decode_to_pcm(media_id)
        Decode-->>App: PCM / 失败
        App->>Audio: 装载并起播
    end
    Audio-->>UI: 播放/电平事件（20 Hz）
```

全局热键注册在 Tauri/Windows 层，不依赖窗口焦点；热键冲突时给出可操作的替换建议，不静默失败。

---

## 7. 媒体流水线

### 7.1 导入

```mermaid
flowchart LR
    Pick[选择文件/拖放/监视目录] --> Canon[路径规范化与去重预检]
    Canon --> Probe[探测容器 / 编码 / 元数据]
    Probe -->|核心格式| Decode[解码/缓存波形]
    Probe -->|长尾格式| Pack{扩展包已安装?}
    Pack -->|是| Host[解码宿主转码到缓存]
    Pack -->|否| NeedPack[标记需要扩展包]
    Decode --> DB[(写入媒体库)]
    Host --> DB
    DB --> UI[增量刷新 UI]
```

**规则**

- 导入是幂等的：同一路径重复导入只更新元数据，不创建重复条目。
- 去重：先按路径规范化匹配；再用体积 + 首尾采样哈希快速筛候选；最后用 BLAKE3 全文件哈希确认。默认不自动删除重复文件。
- 失败隔离：单个文件失败不应中断整批导入；失败项记录原因（损坏、受保护、缺解码器、无音轨）。
- 视频：读取封面/帧缩略图，提取音轨；默认不把视频复制进库。
- 扫描进度通过节流事件推送（例如每 100 ms 一次），避免 IPC 泛滥。

### 7.2 缓存与文件状态

- 原始文件是唯一真实来源，只读访问。所有裁剪、增益、淡入淡出只存在数据库/配置中。
- 波形峰值：按“文件内容哈希 + 声道数 + 目标分辨率”缓存，避免同名不同内容混用。
- PCM 缓存：用于预热、扩展包转码和长视频音轨；有 LRU 容量上限（默认 2 GB，可配置）。
- 缺失文件：启动/扫描时标记 `missing`；保留用户元数据。用户重新定位后，按哈希或路径恢复关联，不重复创建。
- 文件被外部修改：MTime/大小变化时重新探测；内容变化但路径相同，提示“素材内容已变化”，避免静默播放错误版本。

### 7.3 搜索

- SQLite FTS5 `trigram` 处理中英文子串搜索；拼音首字母在内存索引中维护。
- 组合过滤在 SQL 中完成，结果分页返回；排序支持最近导入、最近播放、名称、时长、使用次数。
- 10,000 条素材的性能目标见 PRD；搜索慢查询记录到诊断日志，便于加索引。

---

## 8. 数据模型

### 8.1 数据库位置

```text
%LOCALAPPDATA%\Auralis\
├─ data\library.db
├─ cache\waveforms\
├─ cache\covers\
├─ cache\pcm\
├─ logs\
└─ backups\
```

> 安装目录只读；用户数据与缓存分离，卸载时可选择保留数据。

### 8.2 核心表（示意 SQL）

```sql
-- 分区：层级树，一个素材一个主分区
CREATE TABLE collections (
  id            TEXT PRIMARY KEY,
  parent_id     TEXT REFERENCES collections(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  color         TEXT,
  icon          TEXT,
  sort_key      INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- 媒体：原始文件索引
CREATE TABLE media (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('audio','video')),
  path            TEXT NOT NULL,
  path_key        TEXT NOT NULL UNIQUE,  -- 规范化、大小写不敏感
  content_hash    TEXT,                  -- BLAKE3
  size_bytes      INTEGER NOT NULL,
  mtime_ms        INTEGER NOT NULL,
  duration_ms     INTEGER NOT NULL,
  sample_rate     INTEGER,
  channels        INTEGER,
  container       TEXT,
  codec           TEXT,
  bitrate         INTEGER,
  title           TEXT,
  artist          TEXT,
  album           TEXT,
  has_audio       INTEGER NOT NULL DEFAULT 1 CHECK (has_audio IN (0,1)),
  has_video       INTEGER NOT NULL DEFAULT 0 CHECK (has_video IN (0,1)),
  collection_id   TEXT REFERENCES collections(id) ON DELETE SET NULL,
  gain_db         REAL NOT NULL DEFAULT 0,
  trim_start_ms   INTEGER NOT NULL DEFAULT 0,
  trim_end_ms     INTEGER,
  fade_in_ms      INTEGER NOT NULL DEFAULT 0,
  fade_out_ms     INTEGER NOT NULL DEFAULT 0,
  rating          INTEGER NOT NULL DEFAULT 0,
  notes           TEXT,
  cover_key       TEXT,
  waveform_key    TEXT,
  missing         INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX idx_media_collection ON media(collection_id);
CREATE INDEX idx_media_recent ON media(created_at DESC);
CREATE INDEX idx_media_hash ON media(content_hash);

CREATE TABLE tags (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color TEXT
);

CREATE TABLE media_tags (
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  tag_id   TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (media_id, tag_id)
);

CREATE TABLE playlists (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  sort_key   INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE playlist_items (
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  media_id    TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  PRIMARY KEY (playlist_id, position)
);

-- 音效板：分页 + 槽位，槽位引用媒体，不复制媒体
CREATE TABLE soundboards (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  page_count INTEGER NOT NULL DEFAULT 1,
  rows       INTEGER NOT NULL DEFAULT 4,
  cols       INTEGER NOT NULL DEFAULT 4
);

CREATE TABLE pads (
  id           TEXT PRIMARY KEY,
  soundboard_id TEXT NOT NULL REFERENCES soundboards(id) ON DELETE CASCADE,
  page_index   INTEGER NOT NULL,
  slot_index   INTEGER NOT NULL,
  media_id     TEXT REFERENCES media(id) ON DELETE SET NULL,
  label        TEXT,
  color        TEXT,
  hotkey       TEXT,
  play_mode    TEXT NOT NULL DEFAULT 'one-shot',
  gain_db      REAL NOT NULL DEFAULT 0,
  UNIQUE (soundboard_id, page_index, slot_index)
);

CREATE TABLE smart_collections (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  rules_json TEXT NOT NULL,
  sort_key   INTEGER NOT NULL
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);
```

- ID 使用 UUIDv7（时间有序，便于分页与排序）。
- 时间戳统一 UTC 毫秒。
- 全部写操作通过 DB actor；WAL 模式下读并发不阻塞音频。
- 迁移只向前；破坏性迁移先备份数据库，失败时回滚并保留备份。
- 完整表结构、触发器与 FTS 索引在 M0 迁移文件中落地，本文只定义领域模型。

### 8.3 路由配置

路由是运行时对象，但必须持久化：

```json
{
  "schemaVersion": 1,
  "mainOutput": { "endpointId": "{0.0.0.00000000}.{...}", "name": "扬声器", "gainDb": 0 },
  "voiceOutput": { "endpointId": "{0.0.0.00000000}.{...}", "name": "CABLE Input", "gainDb": -3, "enabled": true },
  "sources": [
    { "kind": "soundboard", "gainDb": 0, "sends": { "main": true, "voice": true } },
    { "kind": "microphone", "gainDb": -6, "sends": { "main": false, "voice": true } },
    { "kind": "application", "processPath": "Spotify.exe", "gainDb": -3, "sends": { "main": true, "voice": false } }
  ]
}
```

- 端点保存 `endpointId` 与可读名称；设备变化时按 ID 匹配，找不到则回退默认并提示。
- 路由预设可命名、导入导出；切换预设不重启音频引擎。
- 应用采集中保存可执行文件路径，重启后按路径重新获取 PID。

---

## 9. IPC 契约

### 9.1 原则

- 命令层薄：只做权限、范围、参数校验，然后转给领域服务。
- 全部 DTO 通过 serde + tauri-specta 生成 TypeScript 类型；前端不得手写镜像类型。
- 错误结构统一，前端按 `code` 展示可行动提示；不把 Rust/COM 原始 panic 暴露给用户。
- 大块数据（波形、封面）走二进制/缓存 URL，不塞进 IPC JSON。
- 高频事件（电平）限频至 20 Hz 并合并；不要为每个采样发事件。

### 9.2 命令示例

```rust
#[tauri::command]
async fn library_query(
    state: State<'_, AppState>,
    filter: LibraryFilter,
    page: PageRequest,
) -> Result<Page<MediaCard>, AppError>;

#[tauri::command]
async fn import_paths(
    state: State<'_, AppState>,
    paths: Vec<PathBuf>,
    target_collection: Option<CollectionId>,
) -> Result<ImportJobId, AppError>;

#[tauri::command]
async fn trigger_pad(
    state: State<'_, AppState>,
    pad_id: PadId,
    velocity: Option<f32>,
) -> Result<TriggerReceipt, AppError>;

#[tauri::command]
async fn stop_all(state: State<'_, AppState>) -> Result<(), AppError>;

#[tauri::command]
async fn list_audio_endpoints(state: State<'_, AppState>) -> Result<Vec<AudioEndpoint>, AppError>;

#[tauri::command]
async fn update_route(
    state: State<'_, AppState>,
    route: RoutePatch,
) -> Result<RouteState, AppError>;
```

### 9.3 事件示例

| 事件 | 频率 | 载荷 |
| --- | --- | --- |
| `engine://state` | 状态变化时 | 引擎状态、设备、欠载计数 |
| `engine://meters` | 20 Hz | 每路 peak/RMS（f32 数组） |
| `engine://transport` | 10–20 Hz | 当前播放的 Voice、位置、时长 |
| `library://scan` | 节流 100 ms | 进度、成功/失败计数、当前文件 |
| `devices://changed` | 事件驱动 | 新增强/移除/默认设备变化 |
| `app://toast` | 事件驱动 | 用户可读的提示/错误 |

### 9.4 错误模型

```json
{
  "code": "AUDIO_DEVICE_LOST",
  "message": "输出设备已断开",
  "detail": "端点 ... 在 2026-10-25T11:20:00Z 不可用",
  "retryable": true,
  "hint": "请重新连接设备，或在设置中选择其他输出"
}
```

常见错误码：

- `AUDIO_DEVICE_LOST` / `AUDIO_DEVICE_BUSY` / `AUDIO_FORMAT_UNSUPPORTED`
- `MEDIA_DECODE_FAILED` / `MEDIA_CODEC_PACK_REQUIRED` / `MEDIA_NOT_FOUND`
- `CAPTURE_UNSUPPORTED_OS` / `CAPTURE_TARGET_EXITED` / `CAPTURE_PROTECTED_CONTENT`
- `LIBRARY_DB_BUSY` / `LIBRARY_MIGRATION_FAILED`
- `ROUTE_VIRTUAL_ENDPOINT_MISSING`
- `PERMISSION_DENIED` / `INVALID_ARGUMENT`

---

## 10. 失败与恢复

| 场景 | 检测 | 行为 | 用户提示 |
| --- | --- | --- | --- |
| 主输出设备拔出 | 设备通知 / WASAPI 错误 | 停止写入，保留图；等待重新插入或回退默认设备 | 顶部状态条 + 一键选择设备 |
| 副输出断开 | 设备通知 | 关闭该路，主输出继续 | “虚拟麦克风已断开”，不中断播放 |
| 默认设备变化 | 通知 | 若配置为“跟随系统默认”，切换并重建；否则保持不变 | 可撤销的提示 |
| 音频欠载 | 渲染线程计数 | 记录计数；连续超过阈值时自动增大缓冲一档 | 设置中显示“稳定性保护已启用” |
| 文件被删除/移动 | 扫描/播放失败 | 标记 missing，暂停相关槽位 | 检查器提供重新定位 |
| 解码失败/损坏 | 探测或解码错误 | 该项标记不可播放，其他导入继续 | 显示具体原因与支持格式 |
| 数据库损坏 | 打开/完整性检查 | 保留损坏库备份，尝试从最近备份恢复 | 进入安全模式，不静默清空 |
| 扩展解码宿主崩溃 | 进程退出码/超时 | 杀死并记录，标记该文件失败 | “此格式解码失败”，可重试 |
| UI/WebView 崩溃 | 窗口进程退出 | 主进程保留音频引擎与托盘；重建窗口 | 恢复上次页面 |
| 音频线程 panic | `catch_unwind` | 停止相关输出，保留 UI；允许重启引擎 | 提供诊断包导出 |

### 10.1 恢复原则

- 音频设备重绑使用指数退避（1 s、2 s、4 s，上限 30 s），并响应设备通知立即重试。
- 不因单文件失败阻塞整个扫描。
- 不自动删除用户数据；修复类操作先备份。
- 每次状态转换记录结构化日志（不含音频内容与完整个人路径，必要时脱敏）。

---

## 11. 安全与隐私

### 11.1 Tauri 权限

- 仅启用必要的插件：dialog、global-shortcut、single-instance、updater、opener（受限）、window-state、autostart（可选）。
- 不启用 `shell`/`process` 的任意执行能力；解码宿主由主进程用固定参数启动，路径和参数不经前端。
- 文件系统访问使用用户明确选择的路径与作用域；禁止任意路径读取命令。
- 设置严格 CSP；生产环境仅加载本地资源。
- 前端不可关闭安全边界；所有敏感操作在主进程再次校验。

### 11.2 数据与隐私

- 默认无网络请求；更新检查可关闭。
- 不采集、不录制、不上传音频；应用采集仅在本机混音，且需用户显式添加来源。
- 麦克风仅在用户启用后打开；UI 持续显示活动指示。
- 诊断包由用户主动导出，展示内容清单；默认脱敏用户名与路径。
- 日志不记录音频数据；崩溃转储如启用需征得同意。

### 11.3 解码宿主隔离

- 只接受主进程生成的输入路径与输出临时文件路径，不接受任意参数。
- 设置 CPU/内存/超时上限；失败即终止。
- 运行在应用私有缓存目录，输出文件名不可预测；完成即登记缓存。
- 禁用网络协议与外部库搜索路径；具体限制在 M2 安全评审中落地。
- LGPL 合规：动态链接、许可证与源码获取方式随包附带。

### 11.4 更新完整性

- Tauri updater 使用签名 manifest；客户端内置公钥，拒绝未签名/降级包。
- 更新在独立进程/下次启动时应用，不替换正在使用的 DLL。
- 回滚保留上一版本；失败时不破坏数据目录。

---

## 12. 性能与可观测性

### 12.1 关键指标

| 指标 | 目标 | 落地方式 |
| --- | --- | --- |
| 输入→首帧 | P95 ≤ 60 ms | 引擎时间戳 + 硬件回环测试 |
| 欠载/秒 | 正常负载为 0 | 渲染线程计数，UI 显示 |
| 副输出漂移 | 2 h < 5 ms 校正误差 | 水位记录与测试报告 |
| 启动 | 冷启 ≤ 2 s | 启动阶段 tracing |
| 空闲 RSS | ≤ 150 MB | 任务管理器/ETW 采样 |
| 搜索 | P95 ≤ 50 ms | SQL 查询耗时直方图 |
| 崩溃自由会话 | ≥ 99.5% | 本地崩溃日志/可选统计 |

### 12.2 日志

- `tracing` 结构化日志，按天滚动，默认保留 7 天，单文件上限 10 MB。
- 日志级别：生产 `info`，可切换 `debug`；音频线程不直接写日志，通过无锁环形缓冲交给后台线程。
- 关键事件：设备打开/丢失/重建、图变更、路由变更、导出/导入、数据库迁移、解码宿主失败。
- 诊断包包含：版本、OS/驱动、设备列表、设置（脱敏）、日志、性能计数器；**不含音频与原始文件**。

### 12.3 无网络与隐私默认

- 不引入埋点 SDK 作为默认依赖。
- 若后续加入匿名统计，必须 opt-in、可关闭、文档说明字段，且不包含文件路径/标题/音频。

---

## 13. 测试策略

### 13.1 分层

| 层 | 测试 |
| --- | --- |
| DSP/图 | 纯 Rust 单元测试；正弦/脉冲信号；增益、混音、淡入淡出、限幅的黄金样本 |
| 媒体 | 500+ 文件格式语料；损坏/超大/无音轨/中文路径；探测、波形、转码 |
| 数据 | 迁移、事务、FTS 搜索、批量操作、缺失文件恢复 |
| 音频端到端 | 真机回环录音；延迟测量；设备热插拔；2 小时双输出漂移 |
| UI | Vitest/RTL；虚拟列表、键盘、可访问性；Playwright/Tauri WebDriver 冒烟 |
| 稳定性 | 32 路并发、循环 8 小时、随机导入中断、数据库写满、解码宿主 kill |
| 安全 | Tauri 权限审计、路径穿越、恶意媒体样本、更新签名验证 |

### 13.2 CI 与真机

- CI（Windows runner）跑格式、Clippy、单元、前端测试与构建体积门禁；没有音频设备的测试用离线图与模拟端点。
- 音频硬件测试在本机/专用测试机执行，结果与配置记录在 `tests/audio/README`。
- 每次发布前跑一次“真实设备矩阵”：板载声卡、USB 耳机、蓝牙（延迟仅记录，不作为低延迟承诺）、VB-CABLE、VoiceMeeter。

---

## 14. 部署与数据目录

```text
安装目录（只读）:
  Auralis.exe
  resources/...
  codec-pack/...
用户目录:
  %LOCALAPPDATA%\Auralis\
    data\library.db
    cache\...
    logs\...
    backups\...
    config\...
```

- 默认按用户安装，不要求管理员权限。
- 卸载默认保留用户数据；显式勾选才删除。
- 数据库迁移前自动备份到 `backups/`，最多保留最近 3 份。
- 便携模式（P2）将所有可变数据放到应用旁的 `data/`，需处理权限与只读介质。

---

## 15. 架构决策摘要

| 决策 | 结论 | ADR |
| --- | --- | --- |
| 桌面技术栈 | Tauri 2 + React + Rust | [ADR-0001](adr/0001-tauri-react-rust.md) |
| Windows 音频后端 | `wasapi` 0.26 + 自研图；应用回环按 OS 能力门控 | [ADR-0002](adr/0002-wasapi-and-app-loopback.md) |
| 解码策略 | Symphonia 核心 + 可选 FFmpeg LGPL 隔离宿主 | [ADR-0003](adr/0003-decoder-strategy.md) |
| 本地数据 | SQLite + 单写 actor + FTS5 | [ADR-0004](adr/0004-local-first-storage.md) |
| 虚拟麦克风 | 首版检测第三方虚拟音频线；自研驱动后置 | [ADR-0005](adr/0005-virtual-microphone-strategy.md) |

## 16. 待验证与开放问题

1. 副输出异步重采样在 VB-CABLE/VoiceMeeter 上的实际漂移曲线与听感。
2. Windows 11 不同 build 上 process loopback 的兼容性，尤其是 Electron 应用、游戏反作弊、浏览器多进程音频。
3. 低延迟目标与 WASAPI 共享模式实际周期的关系；是否需要在 1.0 提供独占模式。
4. 预热缓存的默认容量与命中率；是否应持久化预热数据。
5. 扩展解码宿主用“整段转码”还是“分段流式”；长视频的内存/磁盘权衡。
6. 数据库搜索是否需要在 FTS5 之外引入专门拼音索引，取决于真实素材集测试。
7. 是否支持拖动素材到其他应用（拖放导出）作为后续效率功能。
