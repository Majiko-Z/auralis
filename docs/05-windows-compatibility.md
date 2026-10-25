# 聆境 · Auralis — Windows 兼容性与能力门控

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.1 |
| 日期 | 2026-10-25 |
| 状态 | 规划基线；版本策略已定，M0 真机复核 |
| 适用 | Windows 10 x64、Windows 11 x64 |
| 关联 | [PRD](00-product-brief.md) · [技术选型](01-technology-selection.md) · [架构](02-architecture.md) · [UI 设计](03-ui-design.md) · [里程碑](04-roadmap.md) |

---

## 1. 支持策略

Auralis 必须同时兼容 **Windows 10 与 Windows 11**。核心功能在 Windows 10 上完整可用；只有确实依赖 Windows 11 系统 API 的功能才会被门控，并且必须明确告诉用户最低版本、当前版本和可替代方案。

| 系统 | 支持级别 | 最低版本 | 说明 |
| --- | --- | --- | --- |
| **Windows 10** | 正式支持（核心） | 22H2 x64，Build 19045 | 播放、音效板、媒体库、系统声音采集、设备占用、虚拟音频线输出、麦克风混音均可用；不支持按应用采集 |
| **Windows 11** | 正式支持 | 22H2 x64，Build 22621 | 在 Windows 10 能力基础上，增加按应用/进程树采集 |
| Windows 11 21H2 | 不承诺 | Build 22000 | API 可能可用，但不在支持与测试矩阵内；遇到问题不作为缺陷修复 |
| Windows 10 21H2 及更早 | 不支持 | — | 不保证安装与运行；升级到 22H2 后使用 |
| Windows 10/11 x86 | 不支持 | — | 1.0 仅交付 x64 |
| Windows Server | 不支持 | — | 桌面产品，未验证 Server SKU |

> **关于 Windows 10 生命周期**：Windows 10 22H2 已结束微软主流支持。Auralis 仍提供功能兼容，但不替代操作系统安全更新；安装包与帮助页应如实说明。若未来安全策略要求停止支持，将通过版本公告处理。

### 1.1 能力矩阵

| 能力 | Windows 10 22H2 | Windows 11 22H2+ | 最低要求 / 说明 |
| --- | :---: | :---: | --- |
| 音效板、媒体库、全局热键 | ✅ | ✅ | Windows 10 22H2 |
| 本地音频/视频导入与识别 | ✅ | ✅ | 核心格式；扩展包另装 |
| 输出到物理扬声器 / 耳机 | ✅ | ✅ | WASAPI |
| 输出到第三方虚拟音频线 | ✅ | ✅ | 需 VB-CABLE / VoiceMeeter / VAC |
| 系统整体回环采集 | ✅ | ✅ | WASAPI loopback |
| **按应用 / 进程树采集** | ❌ | ✅ | **至少 Windows 11 22H2（Build 22621）** |
| **扬声器占用检测（应用 → 输出设备）** | ✅ | ✅ | Core Audio 音频会话；标准 WASAPI 应用 |
| **麦克风占用检测（应用 → 输入设备）** | ✅ | ✅ | Core Audio 捕获端会话；非独占/ASIO 场景最可靠 |
| 设备热插拔、会话变化监听 | ✅ | ✅ | Core Audio |
| 深色主题、原生标题栏 | ✅ | ✅ | Windows 10 使用原生暗色标题栏（如支持） |
| Mica / Windows 11 云母材质 | ❌ | ⚠️ | 不作为 1.0 必要能力，不因缺少而降级核心体验 |
| 自研虚拟麦克风驱动 | ❌ | ❌ | 1.0 不提供；使用第三方虚拟音频线 |

> “应用占用检测”与“按应用采集”是两件事：前者只需要 Core Audio 会话元数据，Windows 10 可用；后者使用 process loopback，官方最低客户端为 Build 20348，产品实际仅在 Windows 11 22H2+ 开放。设备占用矩阵表示设计目标，需在 M0/M3 真机验证；捕获端会话的可识别率受应用实现影响，UI 必须保留“未知/受限”状态。

---

## 2. 能力检测实现

### 2.1 版本检测

- 使用 `RtlGetVersion`（或等价的可靠 API）读取真实 `major / minor / build`，不要依赖受 manifest 影响的 `GetVersionEx`。
- 应用启动时生成一次 `OsInfo`，缓存到进程生命周期；系统升级/重启后重新检测。
- 统一封装在 `auralis-platform` crate：

```rust
pub struct OsInfo {
    pub major: u32,
    pub minor: u32,
    pub build: u32,
    pub product_name: String,      // Windows 10 / Windows 11
    pub display_version: String,   // 22H2 等（可尽力读取，不作为判断依据）
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FeatureId {
    PerApplicationCapture,
    // 未来确有 Windows 版本限制的能力必须在此登记
}

pub struct Capability {
    pub available: bool,
    pub minimum: Option<OsRequirement>,
    pub current: OsInfo,
    pub reason: CapabilityReason,  // OsTooOld / RuntimeProbeFailed / Available
    pub alternative: Option<Alternative>,
}
```

### 2.2 判断规则

按下列优先级判断，避免“版本够但运行时失败”被误报为版本不足：

1. **OS 版本**：`PerApplicationCapture` 要求 `build >= 22621`（Windows 11 22H2）。
2. **运行时探测**：在版本满足后，实际创建一次轻量的 process loopback 客户端或调用能力探测；失败则返回 `RuntimeProbeFailed`，附带 HRESULT 与诊断建议。
3. **UI**：先展示版本原因，或运行时原因，两者不混淆。
4. **降级**：`available=false` 时，仍保留入口；点击后展示完整说明，并提供“系统声音采集”的替代路径。

### 2.3 安装与启动门槛

- 安装器检查系统版本；低于 **Windows 10 22H2（Build 19045）** 时拒绝安装，并显示：
  ```text
  聆境 Auralis 至少需要 Windows 10 22H2（Build 19045）或 Windows 11 22H2+。
  当前系统：{产品名} {版本}（Build {build}）。
  ```
- Windows 10 22H2 及以上、Windows 11 均允许安装；应用内再按能力注册表判断具体功能。
- 若应用被手动复制到不受支持的系统并启动，显示不可用页或安全退出，不做半功能运行。
- WebView2 缺失时由安装器 bootstrapper 处理；Windows 10 离线环境提供独立安装说明。
- 不支持的系统版本不上传系统信息，仅在本机显示诊断。

### 2.4 未来新增门控的规则

任何新功能如果依赖特定 Windows 版本：

- 必须在 `FeatureId` 中登记；
- 必须给出**可验证的最低 build**，不能只写“Windows 11”；
- 必须有 `Capability` 单元测试与 Win10 真机测试；
- 必须有替代方案或明确的“无替代”说明；
- UI 不允许直接隐藏入口，让用户无从得知原因；
- 发布说明与帮助文档同步更新。

---

## 3. 统一版本提示规范

### 3.1 展示位置

| 位置 | 形式 | 要求 |
| --- | --- | --- |
| 侧栏/导航入口 | `Win11` 小徽标 + tooltip | 不阻断点击；徽标不是唯一信息 |
| 功能页面 | 内联 `CapabilityNotice` 横幅 | 说明最低版本、当前版本、替代方案 |
| 点击被限制操作 | 轻量对话框或页面内空状态 | 不无限弹窗；关闭后仍能看到常驻提示 |
| 设置 / 关于 | 完整能力列表与检测结果 | 包含 build、运行时探测结果与“复制诊断信息” |
| 帮助 / 错误 | 可复制的说明 | 便于用户搜索与反馈 |

### 3.2 文案模板

**短徽标**

```text
Win11
```

**内联说明（推荐）**

```text
应用级采集需要 Windows 11 22H2（Build 22621）或更高版本。
当前系统：Windows 10 22H2（Build 19045）。

你仍然可以使用「系统声音采集」，捕获整个输出设备的声音。
[改用系统声音采集]  [查看支持版本]
```

**通用模板**

```text
{功能名} 至少需要 {Windows 产品名 + 版本 + Build}。
当前系统：{当前产品名 + 版本 + Build}。

{替代方案或“此功能在当前系统没有替代方案”。}
[主要替代动作]  [查看支持版本]
```

**禁止文案**

- “系统不支持”（没有原因与最低版本）
- “请升级 Windows”（没有说升级到哪个版本）
- 把入口直接隐藏，不告诉用户为什么
- 把运行时失败归咎于系统版本，或反过来
- 使用“需要更新系统”制造恐慌，却不提供当前版本信息

### 3.3 英文参考

```text
Per-app capture requires Windows 11 22H2 (Build 22621) or later.
Current system: Windows 10 22H2 (Build 19045).

You can still use System Audio Capture to record the entire output device.
```

### 3.4 可访问性

- 徽标与提示不能只依赖颜色；使用文字 `Win11` 或图标 + 文本。
- 横幅使用 `role="status"` 或 `role="note"`，不要自动抢焦点。
- 对话框标题与正文均可被屏幕阅读器读取；目标按钮有明确名称。
- 提示在 150%/200% 缩放下不截断；长版本名可换行。
- 页面上的能力状态必须可键盘访问。

---

## 4. Windows 10 专项适配

### 4.1 必做

- **WebView2**：安装器检测 WebView2 Evergreen Runtime；缺失时通过可信 bootstrapper 安装，提供离线安装说明。企业/无网环境需要可选的离线包。
- **原生标题栏**：使用 Windows 原生窗口边框，开启暗色标题栏（`DwmSetWindowAttribute` 的 `DWMWA_USE_IMMERSIVE_DARK_MODE`，注意不同 build 的属性值差异）；不做自绘标题栏，避免 Snap Layouts/高对比度问题。
- **视觉效果**：不依赖 Mica、云母、Windows 11 圆角窗口或 Snap Layouts 自定义命中测试。核心 UI 在 Win10 上仍是完整设计，不退化成“老旧窗口”。
- **文件选择器、托盘、通知、DPI**：在 Win10 真机/虚拟机验证。
- **安装/更新**：NSIS 按用户安装，不要求管理员；WebView2 缺失时可安装。
- **性能**：Win10 参考机不得低于 NFR；WebView2 版本可能较旧，避免使用未广泛支持的 CSS/JS 特性，必要时提供渐进增强。
- **设备占用与采集**：Windows 10 正常提供系统采集与设备占用，但隐藏按应用采集入口的可用状态，改为 `CapabilityNotice`。

### 4.2 明确不做

- 不承诺 Windows 10 上运行按应用采集；
- 不使用未公开的 loopback 变通绕开版本限制；
- 不为 Windows 7/8 做兼容；
- 不通过注册表伪造系统版本；
- 不以“以管理员运行即可”掩盖平台限制。

---

## 5. 测试矩阵

| 维度 | Windows 10 | Windows 11 |
| --- | --- | --- |
| 版本 | 22H2 Build 19045 x64 | 22H2 / 23H2 / 24H2 / 25H2 x64 |
| 安装 | 干净安装、WebView2 缺失、升级、卸载保留数据 | 同左 |
| 核心播放 | 扬声器、USB、HDMI、蓝牙兼容性 | 同左 |
| 系统采集 | 必须通过 | 必须通过 |
| 按应用采集 | 必须显示正确门控，不可崩溃 | 必须实测 ≥ 10 应用 |
| 设备占用 | 输出/输入会话枚举、权限边界 | 同左 |
| 虚拟麦克风 | VB-CABLE / VoiceMeeter 配置 | 同左 |
| UI | 暗色标题栏、DPI、浅色主题、150% 缩放 | 同左 + Windows 11 原生细节 |
| 更新 | 签名升级与回滚 | 同左 |

### 5.1 版本门控验收

- [ ] 在 Windows 10 22H2 上，应用采集入口可见且标识 `Win11`，不会直接消失。
- [ ] 点击后显示：最低要求 `Windows 11 22H2（Build 22621）`、当前系统 `Windows 10 22H2（Build 19045）`、替代方案“系统声音采集”。
- [ ] 替代按钮能真正打开系统采集，而不是死链接。
- [ ] 在 Windows 11 22H2+ 上，同一个入口可用，不出现误导性门控。
- [ ] 在 Windows 11 21H2 或版本不足时，显示同一门控，而不是运行时崩溃。
- [ ] 字号、语言、深浅主题下提示完整可读。
- [ ] 设置页的“关于/能力”列出检测结果与 build，可复制诊断信息。

---

## 6. 发布检查清单

- [ ] 安装器在 Windows 10 22H2 干净虚拟机通过；WebView2 缺失场景通过。
- [ ] 低于 Windows 10 22H2 的系统会被安装器明确拒绝，提示最低版本与当前版本。
- [ ] Windows 10 上按应用采集入口显示正确门控，系统采集可用。
- [ ] Windows 11 22H2/当前主流版本上按应用采集通过兼容矩阵。
- [ ] 所有版本限制文案都有最低 build、当前 build、替代方案。
- [ ] 帮助页、发布说明、已知问题与 UI 文案一致。
- [ ] 无 Win11 专属 API 在 Win10 上被无条件调用；调用点均有能力检测或运行时兜底。
- [ ] 诊断包包含 OS build 与能力检测结果，便于支持。
- [ ] 不宣传“所有 Windows 版本均可按应用采集”。

---

## 7. 参考

- [Microsoft: Audio Sessions（渲染会话与捕获会话、会话状态）](https://learn.microsoft.com/en-us/windows/win32/coreaudio/audio-sessions)
- [Microsoft: IAudioSessionControl2（进程 ID / 会话标识）](https://learn.microsoft.com/en-us/windows/win32/api/audiopolicy/nn-audiopolicy-iaudiosessioncontrol2)
- [Microsoft Q&A: 检测麦克风被哪个应用使用（捕获端会话枚举示例）](https://learn.microsoft.com/en-us/answers/questions/214055/is-it-possible-to-get-status-or-event-when-device)
- [Microsoft: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS（最低 Build 20348）](https://learn.microsoft.com/en-us/windows/win32/api/audioclientactivationparams/ns-audioclientactivationparams-audioclient_process_loopback_params)
- [Microsoft: Application loopback audio capture sample](https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/)
