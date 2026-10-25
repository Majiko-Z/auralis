# 聆境 · Auralis — 技术选型

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.2（规划基线） |
| 日期 | 2026-10-25 |
| 状态 | 已决策，M0 原型验证后复审 |
| 关联 | [PRD](00-product-brief.md) · [架构](02-architecture.md) · [ADR](adr/) |

---

## 1. 结论先行

Auralis 采用 **Tauri 2 + React 19 / TypeScript + Rust 自研音频引擎**：

| 层 | 选择 | 决策理由 |
| --- | --- | --- |
| 桌面壳 | **Tauri 2** | 安装包小、内存低于 Electron、Rust 与音频引擎同进程边界清晰；WebView2 在 Windows 11 自带 |
| 前端 | **React 19 + TypeScript + Vite + Tailwind CSS 4 + Radix primitives** | UI 上限高、开发生态成熟、可访问性好；按需引入组件，避免重型 UI 框架 |
| 本地音频 | **Rust + WASAPI（`wasapi` 0.26）** | 直接控制共享/独占模式、设备通知、系统回环与按应用回环；无需 C#/C++ 胶水 |
| 音频引擎 | **自研混音/路由图** | 多源、多输出、低延迟、预热缓存、漂移补偿都需要领域专用设计 |
| 解码 | **Symphonia（核心）+ 可选 FFmpeg LGPL 扩展包** | 常见格式零额外安装；长尾格式与视频容器用隔离的解码宿主覆盖 |
| 设备占用 | **Core Audio 渲染/捕获端点会话枚举** | 读取应用 → 扬声器/麦克风占用关系，不读取音频；Win10/11 可用 |
| 系统能力 | **`auralis-platform` 能力注册表** | `RtlGetVersion` + 运行时探测；Win11-only 功能统一门控与精确版本提示 |
| 元数据 / 存储 | **lofty + SQLite（rusqlite，FTS5）** | 单机、事务可靠、搜索与迁移可控；无需常驻数据库服务 |
| 视觉 | **Canvas 波形 + 虚拟化列表** | 10,000 条素材仍流畅；避免把音频解码搬到 WebView |
| 安装 | **NSIS（按用户）+ WebView2 bootstrapper；签名更新** | 无需管理员、安装快、可持续升级 |

**核心边界**：Windows 10 22H2 x64（Build 19045）支持播放、媒体库、系统采集与设备占用；**按应用采集依赖 Windows 10 build 20348+ 的官方 API，产品仅在 Windows 11 22H2+（Build 22621）开放**，并在 Windows 10 上显示精确的最低版本提示与替代方案。虚拟麦克风首版依赖第三方虚拟音频线，不在 1.0 自研内核驱动。完整策略见 [Windows 兼容性](05-windows-compatibility.md)。

---

## 2. 选型约束与优先级

| 约束 | 含义 | 对选型的实际影响 |
| --- | --- | --- |
| 音频延迟 | 点击/快捷键到出声要快，且长期稳定 | 必须能直接使用 WASAPI 事件驱动与设备周期，不能依赖浏览器音频栈 |
| 多源路由 | 音效、麦克风、应用、系统声音可独立混音 | 需要自建图与多输出；高层播放器库不够 |
| 轻量 | 安装包小、内存低、启动快 | 倾向系统 WebView + 原生后端；拒绝 Electron |
| 现代 UI | 精美、可迭代、支持复杂拖拽/虚拟列表 | Web 技术最合适；原生 UI 也可行但迭代成本高 |
| 单机可靠 | 文件、数据库、设置都要可控 | SQLite + 本地文件缓存；不做云依赖 |
| Windows 深度 | 回环采集、设备通知、虚拟音频线兼容 | Rust 侧直接调用 Win32/COM，不能被跨平台抽象绑住 |
| Win10 + Win11 | 不能为 Win11 牺牲 Win10 核心体验 | 核心路径使用 Win7+/Win10 可用 API；Win11 专属能力集中登记、统一门控与提示 |
| 开发效率 | 单人/小团队尽快做出垂直切片 | 前端采用成熟 React 生态；音频模块隔离，可独立测试 |

评分权重反映本项目特性：**音频能力 25%，性能与体积 20%，UI 表现 20%，开发效率 15%，生态 10%，打包/安全 10%**。

---

## 3. 候选方案对比

评分 1–5，括号内为加权得分。

| 方案 | 音频控制 | 性能/体积 | UI 表现 | 开发效率 | 生态 | 打包/安全 | 加权总分 |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tauri 2 + React + Rust** | 5 | 5 | 5 | 3 | 4 | 5 | **4.60** |
| .NET 8 + WinUI 3 / WPF + NAudio | 5 | 3 | 4 | 5 | 4 | 4 | 4.20 |
| C++ + Qt 6 | 5 | 4 | 3 | 2 | 4 | 3 | 3.65 |
| Electron + Node 原生插件 | 3 | 1 | 5 | 5 | 4 | 2 | 3.30 |
| Flutter Desktop | 2.5 | 3 | 4 | 3.5 | 2.5 | 3 | 3.10 |

### 3.1 Tauri 2（选择）

**优势**

- Rust 后端可直接封装 WASAPI/COM，音频线程与 UI 隔离，性能与内存可控。
- 安装包通常远小于 Electron；WebView2 在 Windows 11 预装，Windows 10 可用 bootstrapper。
- Web 前端能实现现代视觉、复杂布局、拖拽、虚拟列表、命令面板，设计与迭代速度快。
- Tauri 的能力模型、CSP、签名 updater 适合本地工具类应用。

**代价与应对**

- WebView2 仍是一个额外进程，内存不是“零成本”；预算按 150 MB 上限设计，并做真实低配机测试。
- Rust + React 双语言增加协作复杂度；用类型生成（tauri-specta）与清晰的 IPC 契约降低摩擦。
- Windows 原生观感需要刻意设计；窗口标题栏、缩放、DPI 与托盘需专项打磨。

### 3.2 .NET + WinUI 3 / WPF（次优）

C# 的 NAudio/ManagedBass 生态成熟，Windows 集成好，开发效率高；本项目的音频需求也能实现。未选择的原因：

- WinUI 3 的稳定性、部署与自绘复杂控件的体验仍有摩擦；WPF 视觉现代化成本高。
- 自包含 .NET 安装包通常更大（约 60–100 MB 级别），不符合“尽可能轻”。
- 按应用回环仍需 P/Invoke，C# 侧对细粒度 COM/线程调度的控制不如 Rust 直接。
- 如果团队更熟 C#，这是最合理的备选；架构中的音频图可以一对一映射。

### 3.3 C++ + Qt（不选）

延迟与资源控制最好，Qt 控件也能做得专业；但 UI 迭代、设计还原、可访问性与现代交互成本明显高，招人/维护更困难。除非未来需要自研驱动或专业级 DSP，否则不值得作为首版主干。

### 3.4 Electron + Node（不选）

UI 生态最好，但 Chromium + Node 的常驻内存与安装体积与本项目“轻快”目标冲突；音频仍需原生插件，复杂度并没有降低。

### 3.5 Flutter Desktop（不选）

视觉一致、开发效率不错；Windows 音频插件生态薄，复杂桌面集成（托盘、全局热键、原生对话框、WebView 生态）需要更多自建，低延迟音频仍要写 C++/Rust 插件。

---

## 4. 前端技术栈

| 组件 | 选择 | 说明 |
| --- | --- | --- |
| 框架 | React 19 + TypeScript（strict） | 并发渲染、成熟生态、易于组织大型功能 |
| 构建 | Vite | 快速 HMR；生产构建按路由拆分 |
| 样式 | Tailwind CSS 4 + CSS 变量 | 设计令牌集中在 CSS 变量；Tailwind 负责布局与状态变体 |
| 可访问原语 | Radix UI primitives | 对话框、菜单、Tooltip、Tabs 等无样式原语；样式自持，避免通用组件库的视觉同质化 |
| 图标 | Lucide（按需导入）或项目内 SVG | 保持 1.5–1.75px 线性风格；关键品牌图形自绘 |
| 客户端状态 | Zustand | 播放、路由、UI 面板等短生命周期状态，轻量且可测试 |
| 服务端状态 | TanStack Query | IPC 查询缓存、失效与分页；减少手写 loading 状态 |
| 大列表 | TanStack Virtual | 10,000 条素材网格/列表虚拟化 |
| 拖拽 | dnd-kit | 分区移动、槽位绑定、排序；支持键盘拖拽 |
| 国际化 | i18next + react-i18next | 中文默认、英文第二语言；文案按 feature 分域 |
| 波形 | Canvas 2D（自绘） | 读取 Rust 生成的峰值数组；虚拟化时只渲染可视区域 |
| 表单 | React Hook Form + Zod | 设置与元数据编辑；Zod schema 与 Rust DTO 对齐 |
| 测试 | Vitest + Testing Library + Playwright/Tauri WebDriver | 组件测试 + 关键桌面流程 E2E |

**性能纪律**

- 不把 Web Audio API 当作播放引擎；WebView 只显示状态与峰值。
- 初始路由 JS 目标 ≤ 300 KB gzip；大型页面懒加载。
- 动效以 CSS transform/opacity 为主，避免布局抖动；默认尊重 `prefers-reduced-motion`。
- 不使用全量图标库、不引入 Ant Design/Element 等重型组件包。
- 所有 Tauri `invoke` 参数与事件有生成类型；禁止 `any` 穿过 IPC 边界。

---

## 5. 音频后端与引擎

### 5.1 为什么用 `wasapi` 0.26，而不是 cpal/rodio/NAudio

- **cpal / rodio**：跨平台抽象好，但缺少按应用回环、音频会话枚举、输出端点精细路由、设备通知与共享模式周期控制；最终仍要写 Windows 专用代码。
- **NAudio**：C# 侧成熟，但会把项目拆成 C# + Rust/JS 三栈，安装包也更大；本项目选择 Rust 原生。
- **直接手写 COM**：可控但重复造轮子且容易在 COM 生命周期、错误处理上出错。
- **`wasapi` 0.26**：已提供播放/采集、共享/独占、事件/轮询、回环、设备通知、会话枚举，以及 `new_application_loopback_client` 按进程树采集；正好覆盖本项目 90% 的底层需求。缺少的接口可通过 `as_iaudioclient()` 或 `windows` crate 补足。

**版本策略**：锁定 `wasapi` 的 minor 版本并提交 `Cargo.lock`；升级前跑真机音频回归。`wasapi` 0.26 需要 Rust 1.85+（其 `record_application` 示例需要 1.88+），本机 Rust 1.91 满足。Cargo 现阶段通过 `windows 0.62.x` 间接依赖 Win32 API。

> **M1 实现说明（0.2.0）**：首个可用音效板通过 `cpal 0.15` 的 WASAPI 后端打开系统默认输出，以尽快交付“导入 → 播放 → 持久化”闭环；默认输出、32 路混音、主音量与 Symphonia 解码已经工作。直接使用 `wasapi` 0.26 的设备精细控制、双输出、设备通知与采集仍按计划在 M3 接入。M1 的混音回调使用短临界区与 `try_lock` 保底，不宣称达到最终实时无锁标准；M3 会替换为有界命令通道/环形缓冲。

### 5.2 自研引擎范围

自研但不重复实现底层 I/O：

```text
WASAPI I/O（wasapi crate）
  └─ 事件驱动 render/capture 客户端
       └─ Auralis Audio Graph（自研）
            ├─ Source / Voice 管理（预热、重采样、播放策略）
            ├─ Bus 混音、增益、声像、静音/独奏
            ├─ 安全限幅
            ├─ 多输出分发与漂移补偿
            └─ 电平/状态原子量
```

**关键设计**：

- 内部统一格式：**48 kHz / f32 / 立体声**；源在装载或解码阶段重采样（rubato），降低实时线程分支。
- 主输出使用 WASAPI **共享模式**、事件驱动、设备允许的最小周期附近（目标 10 ms 周期 + 20 ms 安全缓冲）。共享模式可通过 `AUTOCONVERTPCM` 接受 48 kHz，兼容性优先。
- 独占模式作为 P2 高级选项，不进入首版关键路径（会抢占其他应用音频）。
- 所有控制命令通过无锁/有界通道进入音频线程；**音频回调中禁止**：内存分配、文件 I/O、日志格式化、Mutex 等待、IPC。
- 主输出渲染线程是时钟主控；副输出使用独立线程 + 环形缓冲 + 自适应重采样补偿漂移，2 小时误差目标 < 5 ms 并不产生可闻校正。
- 音效预热：为最近/常用音效维护“起播缓存”（前 N 秒 PCM，LRU 内存上限可配置，默认 64 MB），将按键到首帧的路径压到最低；缓存未命中时仍走正常解码路径。
- 安全限幅：主输出使用零延迟软拐点限幅/软削波，防止多音效叠加造成数字削波；UI 显示峰值并提示。

> 精确的线程模型、缓冲参数、故障恢复与数据模型见 [系统架构](02-architecture.md)。

---

## 6. 编解码策略

### 6.1 为什么不用单一解码器

- **Symphonia** 纯 Rust、安全、无额外二进制，覆盖 WAV/FLAC/MP3/OGG Vorbis/AAC-LC/ALAC/AIFF 等，适合作为核心。
- 但官方状态表中 **Opus 尚未实现**，WMA、HE-AAC、AC-3/DTS、APE 等也不在覆盖范围；视频容器仅部分支持。
- 纯 FFmpeg 虽然覆盖最广，但会使核心安装包变大，并把 C 解析器暴露给主进程，违背“轻量 + 稳定”的优先级。

### 6.2 两层解码方案

| 层级 | 解码器 | 覆盖 | 交付方式 |
| --- | --- | --- | --- |
| **核心层** | Symphonia 0.6（启用 aac/isomp4/mkv/mp3/flac/ogg/vorbis/wav/aiff/alac/pcm 等特性） | WAV、AIFF、FLAC、MP3、OGG Vorbis、AAC-LC（M4A/MP4）、ALAC、PCM/ADPCM、部分 MKV 音轨 | 内置于应用，安装即用 |
| **扩展层** | FFmpeg（LGPL 最小构建） | Opus（OGG/WebM）、WMA、HE-AAC/AACv2、AC-3/E-AC-3、DTS、APE、WavPack、MP4/MOV/MKV/WebM/AVI/TS 等视频容器中的音轨 | 独立“扩展编解码包”，默认在安装器中勾选，可后装/卸载 |

**处理流程**

1. 导入时先由 Symphonia/lofty 探测；能原生解码的文件直接进入库。
2. 探测失败或属于视频容器时，若扩展包已安装，交给**隔离的解码宿主进程**处理。
3. 解码宿主优先输出归一化 48 kHz f32 PCM 到应用缓存；短音效导入时完成转码，长视频按需生成可播放缓存。
4. 主引擎只消费 PCM 缓存，不直接加载 FFmpeg；编解码器崩溃不会带崩主进程。
5. 无扩展包时，UI 明确显示“需要扩展编解码包”并给出安装入口，不伪装成损坏文件。

**为什么隔离解码器**：FFmpeg 是成熟的 C 代码，但面对恶意/损坏文件时仍可能有崩溃风险。把长尾格式放在独立进程，既满足“绝大多数格式”的需求，也保护实时音频与用户数据。

### 6.3 格式与识别预期

> “识别”包括容器/编码探测、音轨选择、元数据与封面读取、时长/采样率识别、能否播放的明确判定。

| 格式族 | 核心版 | 扩展包 |
| --- | :---: | :---: |
| WAV / AIFF / FLAC / ALAC | ✅ | ✅ |
| MP3 / OGG Vorbis | ✅ | ✅ |
| AAC-LC（M4A/MP4） | ✅ | ✅ |
| Opus（OGG/WebM） | ❌ | ✅ |
| WMA / HE-AAC / AC-3 / DTS / APE / WavPack | ❌ | ✅ |
| 视频中的音轨（MP4/MKV/MOV/WebM/AVI/TS） | 部分（容器+编码支持时） | ✅ |
| 受 DRM / 加密保护的内容 | ❌ | ❌ |

**体积目标**：核心安装包 ≤ 25 MB；扩展包 ≤ 40 MB；完整安装 ≤ 65 MB。实现时用最小化 FFmpeg 编译裁剪 demuxer/decoder，禁用无关滤镜、编码器、网络与设备模块。

### 6.4 许可证与发布

- Symphonia：MPL-2.0，适合静态链接；保留许可证与修改说明。
- lofty：MIT/Apache-2.0（以实际版本为准），保留声明。
- FFmpeg：仅使用 **LGPL 2.1+ 构建**，动态链接，禁用 GPL 组件（如 libx264）；随包附 LGPL 文本、构建配置与源码获取方式；发布前由法律/合规审阅。
- 编解码专利（AAC 等）依赖地区与商业模式；如未来收费分发，需要单独评估授权。
- 不内置任何来源不明的音效素材。

---

## 7. 采集技术

### 7.1 按应用采集

- API：`ActivateAudioInterfaceAsync` + `AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK`，捕获指定 PID 的进程树；`wasapi` 0.26 封装为 `AudioClient::new_application_loopback_client(pid, include_tree)`。
- 会话发现：通过 `IAudioSessionManager2` 枚举当前音频会话，取 PID → 进程名/图标/窗口标题；UI 只展示当前有播放流的应用，并提供“所有进程”选择器。
- 模式：包含目标进程树；后续支持排除模式（捕获系统声音但排除某应用）。
- 生命周期：应用重启导致 PID 变化时，按可执行文件路径 + 用户确认重新绑定；采集源无声音时显示“等待中”，不报错刷屏。
- 兼容性：受 DRM 保护、使用独占模式、ASIO/内核流、系统受保护音频可能采集不到；UI 提供原因说明与“改采系统声音”的降级入口。
- **语义边界**：回环采集是复制播放流，不会让源应用停止原输出，也不能替其他应用切换输出端点。若源应用与 Auralis 都输出到同一扬声器，会产生双重播放；UI 必须警告，并引导把源应用送到虚拟/另一端点，或接受采集结果作为额外监听。跨应用自动改道不在 1.0 范围。

**官方最低要求**：Microsoft 文档标注 process loopback 的最低客户端为 **Windows 10 build 20348**，该构建对应 Windows Server 2022 / Windows 11 世代；Windows 10 22H2 的 build 19045 不满足官方要求。因此产品按“Windows 11 专属能力”呈现，而不是承诺所有 Windows 10 都可按应用采集。

**产品支持门槛**：仅 Windows 11 22H2（Build 22621）及以上开放，Windows 11 21H2 不承诺。Windows 10/11 能力矩阵与精确提示见 [Windows 兼容性](05-windows-compatibility.md)。OBS 等工具声称支持 Windows 10 2004+，可能依赖不同实现或存在版本差异；Auralis 以官方文档和真机验证为准。

### 7.2 系统采集

- WASAPI loopback 捕获默认/指定渲染端点的整体混音，Windows 10 也可用。
- 默认关闭，开启时 UI 显示反馈风险（若再路由回同一设备会产生回声）。
- 与按应用采集共用 `CaptureSource` 抽象，格式、重采样、增益与路由行为一致。

### 7.3 设备占用：谁在使用扬声器与麦克风

这是独立于“采集音频”的能力：只读取 Windows Core Audio 的会话元数据，不读取、不录制音频。

**输出（扬声器/耳机）**

- 枚举所有活动的渲染端点（`IMMDeviceEnumerator::EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)`）。
- 对每个端点激活 `IAudioSessionManager2`，调用 `GetSessionEnumerator`。
- 遍历会话：`IAudioSessionControl::GetState()`、`IAudioSessionControl2::GetProcessId()`、`GetSessionInstanceIdentifier()`、显示名称/图标。
- 会话所属端点就是该会话的播放设备；通过 `PID → 进程树/可执行路径 → 应用` 映射，得到“哪个应用正在用哪个扬声器”。
- 一个应用可能同时有多个端点、多个会话；UI 按应用聚合，但保留“设备/会话”明细。

**输入（麦克风）**

- 枚举活动的捕获端点（`eCapture`），激活 `IAudioSessionManager2` 并枚举其会话。
- Windows 的音频会话可以包含**捕获流**；通过会话状态与进程 ID，能识别“哪个进程打开/占用了哪个麦克风”。Microsoft Q&A 中有可工作的捕获端会话枚举示例，Windows 10/11 均可用。
- 语义必须准确：**“占用/使用中”不等于“正在录到有效声音”**。部分应用会保持麦克风流打开但静音；UI 不宣称“正在录音”。
- 对跨进程会话或受保护进程，`GetProcessId` 可能为 0/系统进程；此时显示会话显示名、图标或“未知应用”，不猜测。
- Auralis 自己的采集会话默认过滤，可通过“显示 Auralis”查看。

**限制**

- 独占模式、ASIO、内核流（Kernel Streaming）可能完全绕过共享音频引擎，无法枚举。
- 跨进程会话、UWP 音频代理、浏览器子进程可能导致 PID 与用户可见应用不一致；需要进程树/会话名兜底。
- 会话枚举只在本机、当前用户上下文可用；不要求管理员权限，但也不应访问其他用户会话。
- 会话状态变化可通过通知接收；为避免遗漏，页面可见时以 1–2 s 周期轻量重扫作为兜底。
- 不通过 ETW、句柄扫描或提权方式强行识别应用，避免隐私与稳定性风险。

**实现建议**

- 封装为 `AudioSessionInventory`，输出 `DeviceUsageEntry` 列表；与渲染/采集引擎共享端点 ID，避免 ID 格式不一致。
- UI 使用“设备占用”页展示两种视图：按应用、按设备；提供刷新、过滤系统声音、显示 Auralis 的开关。
- 隐私说明明确：只读取会话元数据，不读取音频；数据不离开本机。

### 7.4 Windows 10/11 能力门控

- 统一 `auralis-platform` 模块：用 `RtlGetVersion` 读取真实 build，生成 `FeatureId + Capability`，供 UI 与命令层共同使用。
- 每个 Win11-only 能力必须登记最低版本；当前只有 `PerApplicationCapture = Windows 11 22H2 (22621)`。
- 版本满足后再做运行时探测，区分“系统版本不足”和“当前驱动/API 不可用”。
- 文案固定包含：最低版本、当前版本、替代方案；不在 Win10 上隐藏入口。
- 跨版本支持策略、文案模板和测试矩阵集中在 [Windows 兼容性](05-windows-compatibility.md)。

---

## 8. 虚拟麦克风策略

### 8.1 首版：检测 + 引导 + 预设，不捆绑驱动

Windows 没有系统内置的虚拟音频设备。首版支持检测常见虚拟音频线：

- VB-Audio Cable（`CABLE Input` 渲染端 / `CABLE Output` 录音端）
- VoiceMeeter 系列
- Virtual Audio Cable（VAC）

配置流程：

1. 用户在“输出路由”中添加虚拟麦克风。
2. Auralis 检测到虚拟渲染端后，将其作为副输出；用户点击“测试”，Auralis 播放测试音并显示电平。
3. 应用内图文引导用户在 Discord/游戏/会议软件中选择对应的虚拟录音端。
4. 若未安装，提供官方网站链接与安装步骤；明确说明需要管理员权限的是驱动安装器，不是 Auralis 本身。

**为什么不把第三方驱动打包进安装包**：再分发条款、版本锁定、驱动签名与安全问题都不可控。先建立稳定兼容层，再决定是否自研或商业授权。

### 8.2 1.0 之后：自研虚拟音频设备的评估

需要 Windows 内核音频驱动（可参考 Microsoft 的 Virtual Audio Device Driver 示例），涉及 WDK、EV 代码签名、HLK/WHQL、驱动崩溃与安全审计，成本高。只在以下条件满足时启动：

- 首版验证“虚拟麦克风”是核心留存驱动，且第三方安装是明显流失点；
- 有持续维护驱动签名与兼容性的预算；
- 安全评审与用户数据边界明确。

---

## 9. 数据、搜索与缓存

- **SQLite**（rusqlite，bundled，WAL）：媒体、分区、标签、播放列表、槽位、路由预设、设置、迁移版本。单写线程（DB actor），避免 UI/音频线程阻塞。
- **搜索**：FTS5 + trigram 支持中英文子串；内存中维护轻量索引用于拼音首字母与模糊补全，10k 条目目标 P95 < 50 ms。
- **文件定位**：路径规范化存储；同时记录体积、修改时间与内容哈希（BLAKE3）用于去重与移动恢复。极端非法 Unicode 路径不导致崩溃，而是明确标记不可导入。
- **缓存**：波形峰值、封面缩略图、视频缩略图、归一化 PCM、扩展包转码缓存；统一 LRU 与容量上限，支持“清理缓存”。原始媒体永远不被修改或移动。
- **配置**：数据库内设置表保存业务配置；启动期关键设置可辅以一个小型 JSON 文件以便故障恢复。
- **备份/导出**：P1 提供库清单与设置导出（不含原文件），用于迁移；不把数据库直接塞进同步云盘作为默认方案。

---

## 10. 打包、更新与签名

| 项 | 方案 |
| --- | --- |
| 安装器 | NSIS 按用户安装；可选 MSI 供企业部署；WebView2 evergreen bootstrapper（已安装则跳过）；Windows 10 缺失 WebView2 时提供离线安装路径 |
| 架构 | x64 首发；ARM64 后续 |
| 体积门禁 | CI 记录核心安装包与主二进制大小，超过预算使构建失败 |
| 代码签名 | OV/EV 代码签名证书；未签名构建仅供内部测试，避免公开分发触发 SmartScreen |
| 更新 | Tauri updater + 签名 manifest；增量/全量策略按包体；失败回滚；更新前保存播放状态 |
| 遥测 | 默认关闭；崩溃日志本地保存；如加入 Sentry 之类，必须显式 opt-in 并脱敏 |
| 隐私 | 无网络请求的核心功能；仅更新检查可配置关闭；不读取/上传音频内容 |

---

## 11. 性能与体积预算

参考机型：4 核 8 线程 / 16 GB / Windows 11 / 板载 Realtek 或 USB 声卡。

| 指标 | 预算 | 测量方法 |
| --- | --- | --- |
| 冷启动到可交互 | ≤ 2.0 s（P95） | 应用启动打点，含 WebView 首屏 |
| 空闲内存（RSS 合计） | ≤ 150 MB | WebView2 + 主进程 + 音频进程 |
| 空闲 CPU | < 1% | 5 分钟平均 |
| 输入到出声 | ≤ 60 ms P95（预热） | 硬件回环录音 + 时间戳，或专用测试音 |
| 并发音效 | 32 路无爆音 | 自动化压力测试 + 主观听测 |
| 10k 素材搜索 | ≤ 50 ms P95 | 基准集与 SQL 查询剖析 |
| 核心安装包 | ≤ 25 MB | NSIS 产物 |
| 前端初始 JS | ≤ 300 KB gzip | Vite bundle analyzer |

超过预算时优先降低 WebView 负担与包体，不牺牲音频稳定性。音频线程的实时性优先于 UI 帧率。

---

## 12. 主要风险与应对

| 风险 | 应对 |
| --- | --- |
| `wasapi` 0.26 的行为变更/缺陷 | 锁版本；关键接口封装在 `auralis-audio`；真机回归；必要时用 `windows` crate 直接补 |
| Windows 版本差异导致 app loopback 不可用 | 启动时检测 build + 运行时错误；UI 降级为系统采集；不把功能宣传为所有 Windows 可用 |
| 双输出时钟漂移 | M0 做 2 小时实测；环形缓冲 + 自适应重采样；极端情况给出延迟/重同步选项 |
| FFmpeg 体积与许可证 | 最小 LGPL 构建；隔离运行；独立可选包；合规清单进入发布门禁 |
| WebView2 依赖 | Windows 10 安装时带 bootstrapper；企业离线包提供 Evergreen Standalone 安装器说明 |
| 低配机 WebView 卡顿 | 虚拟列表、Canvas、CSS 动效；早期低配机测试；必要时提供“简洁模式” |
| 实时线程被阻塞 | 无锁命令通道、预分配缓冲、禁止日志/I/O；CI 加静态审查与压力测试 |

---

## 13. 被否决的方案摘要

| 方案 | 否决原因 |
| --- | --- |
| Electron + Web Audio | 体积/内存过大；Web Audio 不适合系统级路由与低延迟多源混音 |
| 纯 Web/PWA | 无法访问 WASAPI 回环、设备枚举、全局热键、虚拟音频端 |
| 纯 Symphonia | 缺少 Opus/WMA/视频容器，无法满足“绝大多数格式” |
| 纯 FFmpeg 核心内置 | 包体大、C 解码器与实时线程同进程的风险；无必要 |
| 自研虚拟音频驱动作为 1.0 前置 | 签名、WHQL、维护成本高，会拖垮首个可用版本 |
| 直接修改其他应用的输出设备 | 无官方跨进程 API；不同应用实现不一致，且会影响全局体验 |
| 引入大型 UI 组件库 | 视觉同质化、包体大、难以做出产品辨识度 |

---

## 14. 版本与依赖策略

- **Rust**：stable，最低 1.88（依据兼容性实际需求）；edition 2024。`rust-toolchain.toml` 在 M0 固定。
- **Node**：22 LTS 及以上；使用 pnpm 并提交 lockfile；本机 Node 24.14.1 可用。
- **版本锁定**：`Cargo.lock` 与 `pnpm-lock.yaml` 进仓库；升级走 PR 并跑音频/性能回归。
- **依赖准入**：新依赖必须说明许可证、维护状态、体积与安全影响；禁止把未知来源二进制放入仓库。
- **更新节奏**：安全修复优先；Tauri/WebView2/FFmpeg 升级必须跑完整设备回归。
- **双系统回归**：每个发布候选在 Windows 10 22H2 与 Windows 11 22H2+ 各跑一次安装、核心播放、设备占用与版本门控；不能只在开发机验证。

---

## 15. 参考

- [Microsoft: Application loopback audio capture sample](https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/)
- [Microsoft: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS（最低 Windows 10 build 20348）](https://learn.microsoft.com/en-us/windows/win32/api/audioclientactivationparams/ns-audioclientactivationparams-audioclient_process_loopback_params)
- [OBS: Application Audio Capture Guide（Windows 10 2004+ 的产品声明，供兼容性参考）](https://obsproject.com/kb/application-audio-capture-guide)
- [`wasapi` crate 文档（0.26，含 application loopback）](https://docs.rs/wasapi/latest/wasapi/)
- [Symphonia README（格式与编解码器支持状态）](https://github.com/pdeljanov/Symphonia)
- [Tauri v2: Prerequisites](https://v2.tauri.app/start/prerequisites/)
- [Tauri v2: App Size](https://v2.tauri.app/concept/size/)
- [FFmpeg License and Legal Considerations](https://ffmpeg.org/legal.html)
- [Microsoft: Audio Sessions（渲染/捕获会话、状态与端点关联）](https://learn.microsoft.com/en-us/windows/win32/coreaudio/audio-sessions)
- [Microsoft: IAudioSessionControl2](https://learn.microsoft.com/en-us/windows/win32/api/audiopolicy/nn-audiopolicy-iaudiosessioncontrol2)
- [Microsoft Q&A: 检测麦克风被哪个应用使用](https://learn.microsoft.com/en-us/answers/questions/214055/is-it-possible-to-get-status-or-event-when-device)
- [Windows 10 22H2 更新历史与支持说明](https://learn.microsoft.com/en-us/windows/release-health/release-information)
