# 聆境 · Auralis

> 让每一段声音，都有它的位置。

**Auralis（聆境）** 是一款面向 Windows 的现代桌面音效板与音频路由工作台。它把本地音频/视频素材整理成清晰的分区与音效板，以低延迟播放到指定扬声器，并能采集其他应用的声音，再路由到扬声器或虚拟麦克风。

![状态](https://img.shields.io/badge/status-planning-7C6CFF)
![平台](https://img.shields.io/badge/platform-Windows%2010%2F11-38E0C0)
![技术栈](https://img.shields.io/badge/stack-Tauri%202%20%C2%B7%20Rust%20%C2%B7%20React-5B8CFF)

> 当前仓库处于 **规划与设计阶段**，尚未包含可运行的应用代码。产品、技术、架构、UI 与里程碑文档已完成，下一步是 M0 工程骨架与音频可行性验证。

![聆境 Auralis UI 概念稿](design/ui-concept.png)

---

## 这个项目解决什么

- **按一下就出声**：音效板 + 全局快捷键，低延迟触发本地音效。
- **把声音送到正确的地方**：主输出到扬声器，同时可发送到虚拟音频线，供语音软件当作麦克风输入。
- **收编其他应用的声音**：在 Windows 11 上按应用树采集播放流，再选择输出端；不依赖录音回放或声卡“立体声混音”。
- **把素材管明白**：层级分区、标签、播放列表、智能收藏、搜索、批量编辑、去重、波形与视频缩略图。
- **轻快而好看**：Tauri + 原生 Rust 音频引擎，WebView2 只负责界面；暗色优先、键盘友好、动效克制。

## 平台与能力边界

| 能力 | Windows 10 22H2 | Windows 11 22H2+ |
| --- | :---: | :---: |
| 音效板播放、媒体库、全局快捷键 | ✅ | ✅ |
| 系统整体回环采集 | ✅ | ✅ |
| 按应用/进程树回环采集 | ❌ | ✅ |
| 输出到扬声器 / 虚拟音频线 | ✅ | ✅ |
| 作为虚拟麦克风（需第三方虚拟音频设备） | ✅ | ✅ |

> **重要说明**：Windows 不自带“虚拟麦克风”设备。首版通过检测并引导安装 VB-Audio Cable / VoiceMeeter 等虚拟音频线实现麦克风注入；真正开箱即用的自有虚拟音频驱动需要内核驱动签名，规划在 1.0 之后。产品中的“发送到扬声器”和“发送到虚拟麦克风”是两个独立输出路由。

## 文档

| 文档 | 内容 |
| --- | --- |
| [产品需求文档](docs/00-product-brief.md) | 用户、场景、功能边界、需求与成功指标 |
| [技术选型](docs/01-technology-selection.md) | 候选方案对比、技术栈、编解码与虚拟设备策略 |
| [系统架构](docs/02-architecture.md) | 进程/线程模型、音频图、数据模型、IPC、安全与性能预算 |
| [UI 设计](docs/03-ui-design.md) | 品牌、信息架构、页面规格、设计令牌与交互规范 |
| [里程碑规划](docs/04-roadmap.md) | M0–M5 计划、验收门槛、风险与发布策略 |
| [可视化 UI 概念稿](design/ui-concept.html) | 可交互的桌面端高保真概念界面（浏览器打开） |
| [架构决策记录](docs/adr/) | 关键技术取舍的上下文与后果 |

## 技术一览

```text
桌面壳        Tauri 2
前端          React 19 · TypeScript · Vite · Tailwind CSS 4 · Radix primitives
本地音频      Rust · WASAPI（wasapi 0.26）· 自研混音/路由引擎
编解码        Symphonia（核心格式）+ 可选 FFmpeg LGPL 扩展包
媒体元数据    lofty · SQLite（UTF-8 路径 / FTS5 搜索）
可视化        预计算波形峰值 + Canvas；大型列表虚拟化
打包          Windows x64 · NSIS · 可选 MSI · 签名更新
```

## 计划中的仓库结构

```text
auralis/
├─ src/                    # React 前端
├─ src-tauri/              # Tauri 入口、命令与状态
├─ crates/
│  ├─ auralis-audio/       # 音频图、混音、时钟、WASAPI 封装
│  ├─ auralis-media/       # 探测、解码、缓存、波形
│  ├─ auralis-library/     # SQLite、扫描、标签、搜索
│  └─ auralis-ipc/         # 前后端共享 DTO 与错误模型
├─ codec-pack/             # 可选扩展编解码器资源（后续）
├─ design/                 # Logo、UI 概念稿、设计资产
├─ docs/                   # 产品与工程文档
└─ tests/                  # 跨层集成与音频验收脚本
```

## 下一步

1. 完成 M0：Tauri 工程骨架、CI、SQLite 迁移、WASAPI 播放冒烟。
2. 验证 M1 的点击到出声延迟、并发复音与设备热插拔。
3. 在 Windows 11 真机验证按进程树采集，并确认虚拟音频线双输出漂移方案。

## 开发约定

- Git 分支：`main` 保持可构建；功能使用 `feat/<scope>`，修复使用 `fix/<scope>`。
- 提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/)。
- 文档默认中文，代码标识符与公开 API 使用英文。
- 所有性能结论必须附测试机型、缓冲设置与测量方法。

## 许可

许可证尚未确定（TBD）。在许可证确定前，仓库内容默认保留所有权利，请勿直接再分发。第三方依赖与可选编解码包的许可证将单独归档。
