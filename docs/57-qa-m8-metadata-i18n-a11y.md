# 聆境 · Auralis — 元数据、自动重扫、英文界面与读屏 QA

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.49.0 |
| 日期 | 2026-12-16 |
| 范围 | MP3/FLAC 标签/封面、文件变化、视频音轨、跨页面队列、英文界面、ARIA 审计 |
| 结论 | 全部通过；英文静态界面无中文残留，axe 审计 0 违规 |

## 1. 元数据与封面

使用固定的真实媒体夹具：

- `tagged.mp3`：ID3 标题、艺术家、专辑、PNG 封面；
- `tagged.flac`：FLAC 标签与封面；
- `video.mp4`：H.264 视频 + AAC 音轨。

桌面导入结果：

| 文件 | 标题 | 艺术家 | 专辑 | 封面 |
| --- | --- | --- | --- | --- |
| MP3 | Mp3 Title | Mp3 Artist | Mp3 Album | 有 |
| FLAC | Flac Title | Flac Artist | Flac Album | 有 |
| MP4 | Mp4 Title | — | — | — |

- `get_sound_cover` 返回 `data:image/png;base64,...`；
- MP4 成功提取音频轨，时长约 1.04 秒；
- 数据库 schema 升级为 5，旧库自动迁移。

## 2. 文件变化与自动重扫

- 导入一个 2 秒 WAV；
- 将其重写为 1 秒；
- 等待后台检查周期后，音乐库时长更新为 1000 ms；
- 新文件不会自动入库；只对已索引文件做变化检查。

## 3. 跨页面队列与播放快捷键

| 检查 | 结果 |
| --- | --- |
| 音乐库“播放全部”建立全局队列 | 通过 |
| 2 秒后自动切到下一首 | 通过 |
| 切到概览页后队列仍显示 | 通过 |
| 全局队列条在任意页面可用 | 通过 |
| 4 个播放快捷键绑定持久化 | 通过 |
| 槽位 + 播放控制共 20 个快捷键 | 通过 |

默认播放控制键：`Ctrl+Alt+F5` 播放/暂停、`F6` 下一首、`F7` 上一首、`F8` 停止队列。

## 4. 英文界面

- Settings → Appearance → Interface language 切换简体中文 / English；
- 切换后重新载入，`html lang` 分别为 `zh-CN` / `en`；
- 浏览器中遍历 6 个页面：英文模式没有可见中文、没有中文 `aria-label/title/placeholder/alt`；
- 标题格式为 `Overview · Auralis` 等；
- `npm run i18n:check` 0 failures；
- 语言选择器双向切换通过。

## 5. 读屏与 ARIA

`npm run a11y:check` 使用 axe-core，对：

- 2 种语言 × 2 种主题 × 6 个页面 = 24 次运行；
- 规则：WCAG 2.0/2.1/2.2 A/AA + best-practice。

结果：**24/24 无违规**。

修复项：

- 侧栏与辅助小字对比度提高；
- 为导航地标增加唯一名称；
- `capture-meter` 增加 `role="meter"` 与 min/max/now；
- 英文 aria/title/placeholder 文案由同一字典生成。

## 6. 边界

- 自动化读屏检查不能替代真实 NVDA/Narrator 的线性阅读体验；本版本提供 axe 与键盘/标签审计结果。
- 英文界面覆盖界面静态文案与 aria/title/placeholder；Rust 后端返回的运行时错误诊断仍为中文，尚未全部本地化。
- 视频只提取音频轨；不支持画面、字幕或转码。
- 自动重扫基于轮询（约 8 秒），不是文件系统事件。
- 文件监视只处理已索引文件；新增外部文件仍需手动导入。
