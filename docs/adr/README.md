# 架构决策记录（ADR）

记录对 Auralis 有长期影响的技术决策：背景、选择、后果与待验证条件。编号只增不改；后续决策通过新 ADR 取代旧 ADR。

| 编号 | 决策 | 状态 | 日期 |
| --- | --- | --- | --- |
| [ADR-0001](0001-tauri-react-rust.md) | 桌面技术栈采用 Tauri 2 + React + Rust | Accepted | 2026-10-25 |
| [ADR-0002](0002-wasapi-and-app-loopback.md) | Windows 音频采用 WASAPI，应用采集按版本门控 | Accepted | 2026-10-25 |
| [ADR-0003](0003-decoder-strategy.md) | Symphonia 核心 + 可选 FFmpeg 隔离解码宿主 | Accepted | 2026-10-25 |
| [ADR-0004](0004-local-first-storage.md) | SQLite + 单写 Actor + FTS5 | Accepted | 2026-10-25 |
| [ADR-0005](0005-virtual-microphone-strategy.md) | 首版兼容第三方虚拟音频设备，自研驱动后置 | Accepted | 2026-10-25 |
| [ADR-0006](0006-audio-session-inventory.md) | Core Audio 双端会话检测应用占用的扬声器/麦克风 | Accepted | 2026-10-25 |

## 何时新增 ADR

- 影响到多个模块或长期维护成本的架构、依赖、数据格式、平台边界决策。
- 推翻了已有 ADR 的决定时，新增记录并在旧记录标注 `Superseded by`。
- 不用于日常实现细节；那些写进代码注释或架构文档。

## 模板

```markdown
# ADR-0000：标题

- 状态：Proposed / Accepted / Superseded / Rejected
- 日期：YYYY-MM-DD
- 关联：

## 背景

## 决策

## 后果

## 备选与拒绝理由

## 后续验证
```
