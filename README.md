# 聆境 · Auralis

<img src="design/logo.svg" width="72" height="72" alt="Auralis 黑白工业印花 Ψ× 图标">

> 让每一段声音，都有它的位置。

**Auralis（聆境）** 是一款面向 Windows 的现代桌面音效板与音频路由工作台。它把本地音频/视频素材整理成清晰的分区与音效板，以低延迟播放到指定扬声器，并能采集其他应用的声音，再路由到扬声器或虚拟麦克风。

![状态](https://img.shields.io/badge/status-M2.4%20card%20and%20relocation-7C6CFF)
![版本](https://img.shields.io/badge/version-0.45.1-38E0C0)
![平台](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-5B8CFF)

## 当前进度

**M3 功能范围完成（设备/双输出/系统与应用采集/占用/路由/重采样/清理）；M4/M5 切片完成。**

已经具备：

- Tauri 2 + React + TypeScript 桌面工程，Rust 侧系统信息与 SQLite 设置。
- **白底黑字 / 黑底白字**双主题，可选择跟随系统；主题写入本地 SQLite 并立即生效。
- Windows 版本检测与能力门控：应用级采集精确提示最低版本、当前版本与替代方案。
- SQLite schema v2（设置、媒体索引与 16 个持久音效槽位）、安装元信息和 `--uninstall-cleanup` 卸载清理。
- MSI + NSIS 安装配置：NSIS 当前用户安装，MSI 使用独立 per-user WiX 模板；卸载前调用清理。
- SemVer 版本同步、CHANGELOG、Vitest/Rust 测试与 Playwright UI 溢出检查。
- M1 音效板：原生文件导入、16 槽位、32 路复音、峰值波形、主音量、页面级快捷键与播放进度。
- 可持久化的全局热键：`Ctrl+Alt+槽位键`，应用后台/失焦时仍可触发，冲突逐项反馈。
- 输出设备监督器：每 2 秒检测默认设备/格式变化，流错误自动重建；无设备时重试，设备恢复后重新可用。
- M2 媒体库：列出全部素材，按标题/路径搜索，按已分配/未分配/缺失筛选；导入到库不占用槽位，可预览、分配与移除。
- M2.1 整理层：扁平分区、标签、分区/标签组合筛选；FTS5 trigram 3+ 字符搜索，短词与无 FTS 环境自动回退。
- M2.2 批量整理：多选、全选可见、批量移动分区/加标签/移除；按最近加入、标题或时长排序。
- 批量移除只删索引/槽位引用，原文件不动；批量移动/移除使用事务。
- M2.3 视图：列表/表格切换、固定行高窗口化渲染、6 行 overscan；标签批量查询消除 N+1。
- M2.4：响应式卡片网格、缺失文件重新定位（重新解码，保留分区/标签/槽位）、独立重定位对话框。
- M2.5 切片：媒体库拖放覆盖层、递归目录导入（最多 2,000 文件）、分块导入进度/取消、60 秒文件状态刷新。
- SHA-256 内容指纹（schema v4）、重复项扫描/筛选/徽标；导入时自动计算新文件指纹。
- 重复详情可保留一个索引、移除同组其他索引/槽位引用，原始文件不删除。
- M3 设备层：输出/输入设备枚举、主输出选择持久化、虚拟音频线检测与设置页引导。
- M3 双输出切片：同一混音并行送到主输出与语音输出，两路独立设备/音量。
- 音效板可单独关闭“发送到语音输出”；虚拟麦克风就绪卡提示应选择的录音设备。
- 设备占用页：Windows Core Audio 会话、进程/PID、状态、系统声音，5 秒刷新。
- 应用级采集：Windows 11 进程回环，多应用独立 tap/增益/延迟/静音/主/语音/双路路由，Catmull-Rom 重采样、双向自适应时钟锁定、进程退出自动清理。
- 语音输出延迟补偿 0–500ms，主输出不受影响。
- M4 首启引导：导入、输出、快捷键三步，可跳转媒体库/音频设置，关闭后持久化。
- M4 命令面板：Ctrl+K 搜索导航/主题/停止动作；对话框焦点陷阱。
- M4 全局搜索：Ctrl+K 同时搜索素材（标题/路径/标签/分区）、分区与页面；素材回车直接播放。
- M4 200% 缩放审计与 aria-live 播报：页面/命令面板/导入/播放。
- M5 诊断包：设置页导出本机 JSON，含版本/系统/能力/音频/路径/日志尾部，不含音频。
- M5 内置新手指南：PDF 随安装包编译，顶栏 `i` / 设置页按钮用系统 PDF 阅读器打开。
- M5 内置 VB-CABLE：官方 Pack46 原样随安装包；设置页检测并提权启动官方安装器，附捐赠声明。
- 0.45 音效板传输控制：拖动进度、暂停/继续、上一首/下一首、连续播放；移除 5 分钟硬上限。
- M4 设置页可重看首启引导。
- M3 系统回环采集与路由：默认输出端点 loopback，可混入语音输出，带独立增益/静音/延迟、反馈保护与线性重采样。
- 单实例保护：重复启动只聚焦已有窗口，避免多个实例重复注册热键或写数据库。
- SQLite schema v3：collections/tags/FTS 与 v1/v2 迁移。
- Symphonia 解码 WAV / MP3 / FLAC / OGG / M4A(AAC)，默认输出通过 cpal 的 WASAPI 后端播放；文件只引用路径。
- 纯黑白工业印花 `Ψ×` 图标与真实桌面工作台界面。
- MSI/NSIS 各完成两轮真实安装/卸载：安装目录删除，数据根仅保留一个 `uninstall-meta.json`，无服务/驱动残留。

尚未实现（不伪造状态）：

- M2.5 后续：多级分区树/拖拽、表格列宽/列排序、10k UI 帧率、文件监视/重复项、视频音轨、FFmpeg 扩展包。
- M3：双输出路由、设备占用、应用采集。

M1 尚未包含可重映射热键、每槽裁剪/淡入淡出；这些在后续批次继续。

![M3 系统回环采集（真实 Tauri 桌面运行时）](docs/assets/app-capture.png)

![Auralis M1 音效板（真实 Tauri 桌面运行时，已导入 1 个音效）](docs/assets/app-soundboard-desktop.png)

![Auralis M1 全局热键（真实 Tauri 桌面运行时，11/16 组合注册成功）](docs/assets/app-hotkeys-desktop.png)

![Auralis M1 深色界面（真实 Tauri 桌面运行时）](docs/assets/app-dark-desktop.png)

<details>
<summary>浅色主题</summary>

![Auralis M1 浅色界面（真实 Tauri 桌面运行时）](docs/assets/app-light-desktop.png)

</details>

## 平台与能力边界

Auralis 同时支持 **Windows 10 22H2 x64（Build 19045）** 与 **Windows 11 22H2+ x64（Build 22621+）**。Windows 10 上核心功能完整可用；只有确实依赖 Windows 11 的功能才会被门控。

| 能力 | Windows 10 22H2 | Windows 11 22H2+ |
| --- | :---: | :---: |
| 音效板播放 / 16 槽位 / 主音量 | ✅ M1 | ✅ M1 |
| 媒体库列表 / 搜索 / 分配 | ✅ 0.5 | ✅ 0.5 |
| 扁平分区 / 标签 / FTS 3+ | ✅ 0.6.1 | ✅ 0.6.1 |
| 批量多选 / 移动 / 标签 / 排序 | ✅ 0.7 | ✅ 0.7 |
| 表格 / 卡片 / 窗口化虚拟渲染 | ✅ 0.9 | ✅ 0.9 |
| 卡片 / 拖放 / 目录导入 | ✅ 0.10 | ✅ 0.10 |
| 导入进度/取消 / 健康刷新 | ✅ 0.11 | ✅ 0.11 |
| 内容重复项 / 筛选 / 处理 | ✅ 0.13 | ✅ 0.13 |
| 文件监视 / 处理撤销 / 10k UI 帧率 | ⏳ M2.5 余项 | ⏳ M2.5 余项 |
| 全局热键 / 后台触发 | ✅ 0.3 | ✅ 0.3 |
| 默认输出设备丢失/恢复 | ✅ 0.4 | ✅ 0.4 |
| 主输出选择 / 输入枚举 / 虚拟线检测 | ✅ 0.14.1 | ✅ 0.14.1 |
| 双输出 / 语音输出（同混音） | ✅ 0.15 | ✅ 0.15 |
| 音效板源路由开关 / 虚拟麦引导 | ✅ 0.16 | ✅ 0.16 |
| 扬声器/麦克风设备占用（默认端点） | ✅ 0.17 | ✅ 0.17 |
| 语音输出延迟补偿 | ✅ 0.18 | ✅ 0.18 |
| 首启引导 | ✅ 0.19 | ✅ 0.19 |
| 命令面板（Ctrl+K） | ✅ 0.20 | ✅ 0.20 |
| 对话框焦点陷阱 / 重看引导 | ✅ 0.23 | ✅ 0.23 |
| 系统回环电平监测 | ✅ 0.21 | ✅ 0.21 |
| 系统声音 → 语音输出 | ✅ 0.22 / 增益/静音/延迟/重采样 0.24–0.27 | ✅ 0.22 / 增益/静音/延迟/重采样 0.24–0.27 |
| 应用级回环采集 | ❌ | ✅ 0.36（独立 tap/增益/延迟/静音/路由/双路/清理/双向锁定） |
| 发布清单 / SHA-256 校验和 | ✅ 0.19 | ✅ 0.19 |
| CycloneDX SBOM | ✅ 0.23 | ✅ 0.23 |
| 源矩阵 / 延迟补偿 | ⏳ M3 | ⏳ M3 |
| 系统整体回环采集 | ✅ 0.21 / 路由 0.22 | ✅ 0.21 / 路由 0.22 |
| **按应用/进程树回环采集** | ❌ | ✅ 0.29（多应用） |
| **扬声器 / 麦克风设备占用检测** | ✅ M3 | ✅ M3 |
| 输出到扬声器 / 虚拟音频线 | ⏳ M3 | ⏳ M3 |
| 作为虚拟麦克风（需第三方虚拟音频设备） | ✅ M3 | ✅ M3 |
| 双主题、安装/卸载清理 | ✅ M0 | ✅ M0 |

> **版本提示规范**：不满足条件的功能不会被静默隐藏。入口保留 `Win11` 标识；点击后明确显示“此功能至少需要 Windows 11 22H2（Build 22621）”、当前系统版本，并提供“改用系统声音采集”等替代路径。详见 [Windows 兼容性](docs/05-windows-compatibility.md)。

> **设备占用的边界**：扬声器/麦克风占用来自 Windows Core Audio 音频会话，不读取音频。标准 WASAPI 应用可识别；独占模式、ASIO/内核流和部分跨进程会话可能不可见，UI 会显示“未知/受限”，不承诺 100% 覆盖。

> **虚拟麦克风**：Windows 不自带虚拟麦克风设备。首版计划通过检测并引导安装 VB-Audio Cable / VoiceMeeter 等虚拟音频线实现麦克风注入；自研内核驱动规划在 1.0 之后。

## 安装与卸载

安装包目标为 **MSI + NSIS**：

- NSIS：当前用户安装，不要求管理员权限。
- MSI：独立的 per-user WiX 模板，安装到 `%LOCALAPPDATA%\Programs\Auralis`。
- 可选 WebView2 bootstrapper；Windows 10 缺失运行时时由安装器处理。
- 卸载前调用 `auralis.exe --uninstall-cleanup`：默认删除数据、缓存、日志和 WebView2 profile；设置中可开启“卸载时保留数据”。
- 卸载后最多保留 **一个** `%LOCALAPPDATA%\Auralis\uninstall-meta.json` 元信息文件。
- 不安装服务或驱动，不修改默认音频设备；用户媒体文件只被引用，不会被删除。

完整的数据边界、升级保护、版本规则和验收命令见 [安装、卸载与版本机制](docs/06-installation-and-versioning.md)。

## 开发

```powershell
npm install
npm run tauri:dev

# 质量闸门
npm run version:check
npm run test
npm run build
npm run ui:check

# MSI + NSIS
$env:CARGO_TARGET_DIR = "F:\dev\auralis-target"
npm run tauri:build
npm run install:smoke
```

环境：Windows 10/11 x64、Node 24、Rust stable（MSVC）、VS 2022 Build Tools、WebView2。

## 文档

| 文档 | 内容 |
| --- | --- |
| [产品需求文档](docs/00-product-brief.md) | 用户、场景、功能边界、需求与成功指标 |
| [技术选型](docs/01-technology-selection.md) | 候选方案对比、技术栈、编解码与虚拟设备策略 |
| [系统架构](docs/02-architecture.md) | 进程/线程模型、音频图、数据模型、IPC、安全与性能预算 |
| [UI 设计](docs/03-ui-design.md) | 品牌、黑白字符图标、信息架构、页面规格、设计令牌与交互规范 |
| [里程碑规划](docs/04-roadmap.md) | M0–M5 计划、验收门槛、风险与发布策略 |
| [Windows 兼容性](docs/05-windows-compatibility.md) | Win10/Win11 支持矩阵、版本门控、文案与测试清单 |
| [安装、卸载与版本](docs/06-installation-and-versioning.md) | MSI/NSIS、数据清理、SemVer、升级兼容与 QA |
| [M0 QA 报告](docs/07-qa-m0.md) | M0 自动化、UI 溢出、安装/卸载验证记录 |
| [M1 QA 报告](docs/08-qa-m1.md) | 音频导入/播放、SQLite v2、音效板真实桌面验证 |
| [M1 交叉审查](docs/09-m1-cross-review.md) | M1 核心闭环审查、已修复项、M1.1 backlog |
| [M2 QA 报告](docs/10-qa-m2.md) | 媒体库列表/搜索/筛选/导入不入槽/分配/移除、单实例与安装回归 |
| [M2.1 QA 报告](docs/11-qa-m2-1.md) | 分区/标签/FTS5、schema v3、真实桌面与安装回归 |
| [M2.1 交叉审查](docs/12-m2-1-cross-review.md) | 整理层审查、已修复项与 M2.2 backlog |
| [M2.2 QA 报告](docs/13-qa-m2-2.md) | 批量多选/移动/标签/移除、排序与安装回归 |
| [M2.2 交叉审查](docs/14-m2-2-cross-review.md) | 批量事务、选择收敛与 M2.3 规模风险 |
| [功能缺口审计](docs/15-feature-gap-audit.md) | 对照 M0–M5 的已完成/未完成清单与优先事项 |
| [M2.3 QA 报告](docs/16-qa-m2-3.md) | 表格/虚拟化、10k 后端基准与安装回归 |
| [M2.3 交叉审查](docs/17-m2-3-cross-review.md) | 窗口化风险、10k UI 未测项与下一步 |
| [M2.4 QA 报告](docs/18-qa-m2-4.md) | 卡片网格、缺失文件重定位与安装回归 |
| [M2.4 交叉审查](docs/19-m2-4-cross-review.md) | 卡片虚拟化、重定位风险与文件健康余项 |
| [M2.5 QA 报告](docs/20-qa-m2-5.md) | 拖放/递归目录导入切片 |
| [M2.5 交叉审查](docs/21-m2-5-cross-review.md) | 导入切片风险与 M2.5 余项 |
| [M3 设备层 QA](docs/22-qa-m3-devices.md) | 输出/输入枚举、主输出选择、虚拟音频线检测 |
| [M3 设备层交叉审查](docs/23-m3-device-cross-review.md) | 设备层风险与 M3 路由/采集余项 |
| [M4 首启引导 QA](docs/24-qa-m4-onboarding.md) | 首启三步、跳转与持久化 |
| [M4 首启引导交叉审查](docs/25-m4-onboarding-cross-review.md) | 引导风险与 M4 余项 |
| [M5 发布就绪](docs/26-m5-release-readiness.md) | 发布清单、校验和与 M5 余项 |
| [M4 命令面板 QA](docs/27-qa-m4-command-palette.md) | Ctrl+K、搜索、键盘与动作 |
| [M4 命令面板交叉审查](docs/28-m4-command-palette-cross-review.md) | 面板风险与 M4 余项 |
| [M3 回环采集 QA](docs/29-qa-m3-loopback.md) | 系统回环、电平与边界 |
| [M3 回环采集交叉审查](docs/30-m3-loopback-cross-review.md) | 回环风险与路由余项 |
| [M3 系统声音路由 QA](docs/31-qa-m3-system-route.md) | 系统声音混入语音输出 |
| [M3 系统声音路由交叉审查](docs/32-m3-system-route-cross-review.md) | 格式/反馈/源矩阵余项 |
| [M4 无障碍焦点](docs/33-m4-accessibility-focus.md) | 焦点陷阱、Esc、重看引导 |
| [M4 全局搜索 QA](docs/37-qa-m4-global-search.md) | Ctrl+K 素材/分区/页面、命中与边界 |
| [M4 全局搜索交叉审查](docs/38-m4-global-search-cross-review.md) | 前端过滤、上限、分区联动风险 |
| [M4 200% 缩放与可访问名称 QA](docs/39-qa-m4-zoom-accessibility.md) | 720×450 六页、控件命名、跳转/焦点 |
| [M4 缩放可访问性交叉审查](docs/40-m4-zoom-accessibility-cross-review.md) | 浮层/真实读屏/400% 未测 |
| [M5 卸载数据选择 QA](docs/41-qa-m5-uninstall-choice.md) | 保留/清除行为与偏好文件 |
| [M5 卸载数据选择交叉审查](docs/42-m5-uninstall-choice-cross-review.md) | 无安装器选择页/恢复入口风险 |
| [M5 诊断包 QA](docs/43-qa-m5-diagnostics.md) | 导出内容、排除音频与边界 |
| [M5 诊断包交叉审查](docs/44-m5-diagnostics-cross-review.md) | 脱敏/上传/崩溃收集风险 |
| [M5 内置新手指南 QA](docs/45-qa-m5-bundled-guide.md) | PDF 随安装包、界面入口与释放路径 |
| [M5 内置指南交叉审查](docs/46-m5-bundled-guide-cross-review.md) | 阅读器/版本同步/安装包体积 |
| [M5 内置 VB-CABLE QA](docs/47-qa-m5-vb-cable.md) | 官方包校验、检测、UAC 与许可 |
| [M5 内置 VB-CABLE 交叉审查](docs/48-m5-vb-cable-cross-review.md) | 驱动安装/杀毒/卸载风险 |
| [音效板播放控制 QA](docs/49-qa-m5-soundboard-transport.md) | 进度/暂停/队列/时长 |
| [音效板播放控制交叉审查](docs/50-m5-transport-cross-review.md) | 多路/结束行为/超长音频 |
| [M5 SBOM](docs/34-m5-sbom.md) | CycloneDX、组件数与边界 |
| [M3 应用级采集 QA](docs/35-qa-m3-app-capture.md) | 进程回环、真实采集与边界 |
| [M3 应用级采集交叉审查](docs/36-m3-app-capture-cross-review.md) | 单应用/共享路由风险 |
| [可视化 UI 概念稿](design/ui-concept.html) | 可交互的桌面端高保真概念界面（浏览器打开） |
| [黑白工业印花图标](design/icon-showcase.html) | `Ψ×` 印刷徽记、反白版、套准线、条码与尺寸展示 |
| [架构决策记录](docs/adr/) | 关键技术取舍的上下文与后果 |

## 技术一览

```text
桌面壳        Tauri 2.12
前端          React 19 · TypeScript · Vite 8 · 原生 CSS 设计令牌
本地音频      Rust · cpal/WASAPI（默认输出）· Symphonia
设置/数据     SQLite（rusqlite）· schema v1
系统能力      windows-version · 统一能力门控
设备占用      Core Audio 会话枚举（M3）
测试          Vitest · Rust tests · Playwright Core + Edge 视觉/溢出检查
安装          MSI（per-user WiX）· NSIS（currentUser）· 卸载清理 helper
```

## 计划中的仓库结构

```text
auralis/
├─ src/                     # React 前端（M0 工作台）
├─ src-tauri/               # Tauri 入口、命令、SQLite、Windows 系统信息
│  ├─ windows/              # NSIS hook 与 per-user WiX 模板
│  └─ icons/                # 安装包/窗口图标
├─ scripts/                 # 版本同步、UI 检查、安装卸载冒烟
├─ design/                  # 品牌图标、概念稿、设计资产
├─ docs/                    # 产品、工程、安装与 QA 文档
├─ .github/workflows/       # Windows CI
└─ CHANGELOG.md
```

## 下一步

1. M2.5 余项：文件系统监视/自动重定位、重复处理撤销、10k 连续帧率、多级分区/拖拽、视频/FFmpeg。
2. M3：每应用独立延迟/路由、自适应漂移、高质量抗混叠重采样。
3. M4：国际化；屏幕阅读器真实走查（NVDA/Narrator）；首启引导浮层缩放审计。
4. M5：代码签名、自动更新/回滚、Windows 10 真机、安装器交互式卸载选择。
5. M1.1 并行：可重映射热键、每槽裁剪/淡入淡出、100 文件/30 分钟压力测试。

## 许可

项目许可证尚未确定。图标字形轮廓基于 Noto Serif SC（希腊 `Ψ`）与 Noto Sans SC（拉丁 `×` 与微排版），不含中文字形，遵循 SIL Open Font License 1.1；详见 [设计许可说明](design/licenses/README.md)。



