# ADR-0001：桌面技术栈采用 Tauri 2 + React + Rust

- 状态：**Accepted**
- 日期：2026-10-25
- 决策者：项目发起人 / 架构
- 关联：[技术选型](../01-technology-selection.md) · [架构](../02-architecture.md)

## 背景

Auralis 需要同时满足：

- Windows 上低延迟、多源音频与系统级路由；
- 现代、可迭代、视觉上限高的桌面 UI；
- 尽可能小的安装体积与空闲内存；
- 对文件、设备、更新与权限有清晰的安全边界；
- 单人/小团队能快速交付垂直切片。

候选包括 Tauri + Rust、.NET/WinUI 3、C++/Qt、Electron 和 Flutter。

## 决策

采用 **Tauri 2 + React 19 + TypeScript + Rust**：

- UI：React + Vite + Tailwind CSS 4 + Radix primitives；Zustand/TanStack Query；Canvas 波形与虚拟列表。
- 桌面与后端：Tauri 2 负责窗口、IPC、权限、托盘、全局热键、更新。
- 音频与媒体：Rust 独立 crates；WASAPI 通过 `wasapi` crate；自研混音/路由图。
- 构建与分发：NSIS + WebView2 bootstrapper + 签名更新；x64 首发。

## 后果

**正面**

- 音频引擎与 UI 解耦，音频实时线程不受 WebView 调度影响。
- 安装包通常显著小于 Electron；WebView2 在 Windows 11 预装。
- Web 前端实现复杂桌面 UI 的效率和设计上限高；Rust 提供底层控制与内存安全。
- 单一 Tauri 安全模型便于收紧权限与更新校验。

**负面 / 成本**

- 技术栈包含 Rust + TypeScript 两套心智模型，需要清晰的 IPC 契约与模块边界。
- WebView2 仍是额外进程，低配机性能需要专项优化；不能声称“零内存”。
- 原生窗口、托盘、DPI、辅助功能、代码签名需要单独投入。
- 生态中团队熟悉 Rust 的人相对少，维护成本高于纯 .NET。

## 备选与拒绝理由

| 方案 | 拒绝理由 |
| --- | --- |
| .NET + WinUI 3/WPF + NAudio | 可行为次优；自包含包体更大，WinUI 3 复杂自绘与部署摩擦较多，按应用回环仍需 P/Invoke |
| C++ + Qt 6 | 音频控制极佳，但 UI 迭代、设计还原与人力成本不适合首版 |
| Electron + 原生插件 | 内存/包体与“轻量”目标冲突，音频仍需原生代码 |
| Flutter Desktop | Windows 音频与桌面集成生态薄，复杂控件仍需自建 |

## 约束与后续

- 所有音频核心 crates 不得依赖 Tauri，可在无 UI 环境测试。
- 前端禁止直接访问音频设备、任意文件或命令行；通过最小权限 IPC。
- M0 在目标低配机测量 WebView 启动/内存；不达标时优化拆包、虚拟列表与动效，不轻易更换技术栈。
- 若未来需要重写 UI（例如原生壳），音频引擎和 IPC 契约应可复用。
