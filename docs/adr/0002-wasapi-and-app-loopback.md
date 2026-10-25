# ADR-0002：Windows 音频采用 WASAPI，应用级采集按系统版本门控

- 状态：**Accepted**
- 日期：2026-10-25
- 决策者：项目发起人 / 架构
- 关联：[技术选型](../01-technology-selection.md) · [架构](../02-architecture.md)

## 背景

核心需求：

1. 低延迟播放本地音效；
2. 选择输出端点并支持设备热插拔；
3. 捕获系统或单个应用的播放流；
4. 同时输出到物理扬声器和虚拟音频线；
5. 不依赖常驻服务、浏览器音频栈或第三方录音回放。

Windows 的 WASAPI 提供共享/独占模式、事件驱动、回环捕获、设备通知与会话枚举。

## 决策

- 使用 Rust crate **`wasapi` 0.26** 作为主要 WASAPI 封装，并通过 `windows` crate（当前由其间接引入 0.62.x）补充缺失 API。
- 自研 `auralis-audio`：
  - 内部 48 kHz / f32 / 立体声；
  - 主输出共享模式、事件驱动、目标 10 ms 周期；
  - 主输出作为时钟主轴，副输出使用环形缓冲 + 自适应重采样；
  - 实时回调无锁、无分配、无 I/O。
- 采集：
  - **系统回环**：Windows 10 22H2+ 可用；
  - **按应用回环**：调用 `AudioClient::new_application_loopback_client(pid, include_tree)`，依赖 `ActivateAudioInterfaceAsync` + process loopback；
  - 启动时检测系统 build，运行时兜底错误；Windows 10 不展示该能力，提供系统采集替代。
- **官方最低版本说明**：Microsoft 文档标注 process loopback 最低客户端为 **Windows 10 build 20348**。Windows 10 22H2 为 build 19045，不满足该要求；因此产品将“按应用采集”定位为 **Windows 11 能力**，而不是承诺所有 Windows 10。
- **产品支持门槛**：仅 Windows 11 22H2（Build 22621）及以上开放；Windows 10 上保留入口并显示精确最低版本、当前版本和系统采集替代。详见 [Windows 兼容性](../05-windows-compatibility.md) 与 [ADR-0006](0006-audio-session-inventory.md)。
- 不使用 cpal/rodio 作为主后端，因为它们不能直接覆盖按应用回环、会话与端点控制；也不使用 NAudio 以避免第三语言栈。

## 后果

**正面**

- 直接控制共享/独占模式、事件驱动、设备通知与回环；能力与 Soundpad 类工具匹配。
- `wasapi` 0.26 已提供 application loopback 与示例，降低自写 COM 激活的风险。
- Rust 侧可封装 `unsafe` 边界，便于对实时线程做纪律约束与单元测试。
- 同一套 Core Audio 基础设施可复用于渲染/捕获会话枚举，支持 Windows 10/11 的设备占用检测。

**负面 / 成本**

- Windows 音频生态是最大的兼容性风险来源；不同驱动、USB、蓝牙行为差异大。
- process loopback 在部分应用、受 DRM 保护内容、独占模式/ASIO 应用中不可用。
- `wasapi` 的版本/维护需要跟踪；关键接口可能需要用原始 COM 补足。
- 双输出时钟漂移是持续工程问题，不是一次性开关。

## 备选与拒绝理由

| 方案 | 拒绝理由 |
| --- | --- |
| cpal / rodio | 抽象层缺少应用回环、会话与精细端点控制，最终仍写 Windows 专用代码 |
| NAudio | C# 引入第三技术栈，安装包更大；底层仍需 P/Invoke |
| 浏览器 Web Audio / Electron | 无法可靠访问系统回环与任意输出端点，延迟不可控 |
| 直接 C++ WASAPI | 控制最强，但与 Tauri/Rust 主干的集成成本高；`wasapi` 已覆盖主要需求 |

## 后续验证

- M0 真机验证：设备枚举、热插拔、共享模式最低周期、双输出漂移、10 个应用回环成功率。
- 如 `wasapi` 在 process loopback 上有阻塞缺陷，使用 `windows` crate 直接封装 `ActivateAudioInterfaceAsync`，保持上层接口不变。
- 若目标用户大量使用独占模式/ASIO，需要在 1.x 评估“独占模式输出”与“虚拟音频线”的兼容策略。
- 所有 OS/驱动限制写入产品 UI 与已知问题，不静默失败。
