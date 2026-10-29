# 聆境 · Auralis — M4 200% 缩放与可访问名称 QA

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.38.0 |
| 日期 | 2026-10-29 |
| 视口 | 720×450（1440×900 的 200%） |
| 结论 | 6 个主页面无水平溢出；可交互控件均有可访问名称；跳转链接与焦点可见性已存在 |

![200% 缩放概览](assets/zoom-200.png)

![200% 缩放应用采集](assets/zoom-capture.png)

## 1. 检查方法

- 新增 `npm run ui:zoom`，使用 Edge/Playwright 以 720×450 打开预览。
- 逐页导航：概览、音效板、媒体库、设备占用、应用采集、设置。
- 每页检查：
  - body/html/main/page/topbar 是否水平溢出；
  - 页面右边界是否超出视口；
  - `button/a/input/select/textarea` 是否缺少可访问名称（aria-label、aria-labelledby、title、label、文本、placeholder 任一）。
- 截图写入 `artifacts/ui/zoom/`。

## 2. 结果

| 页面 | 水平溢出 | 未命名控件 |
| --- | --- | --- |
| 概览 | 无 | 0 |
| 音效板 | 无 | 0 |
| 媒体库 | 无 | 0 |
| 设备占用 | 无 | 0 |
| 应用采集 | 无 | 0 |
| 设置 | 无 | 0 |

- 跳转链接 `.skip-link → #main-content` 存在。
- `:focus-visible` 2px 轮廓存在。
- 200% 下侧栏折叠为图标栏，内容改为单列并可纵向滚动。
- UI 37 views 仍全通过。

## 3. 验证

| 检查 | 结果 |
| --- | --- |
| 200% 视图 | 6 |
| 失败 | 0 |
| UI 检查 | 37 views，0 failures |
| 截图 | 6 张 |
| 安装卸载 | MSI/NSIS 各两轮通过 |

## 3.1 安装包

| 包 | 大小 | SHA256 |
| --- | --- | --- |
| MSI 0.38.0 | 3,891,200 B（3.71 MiB） | `C9BF4ABA8DE7822C3C0EC262DBAC146F023716E74FB526131A99FF40E40237D1` |
| NSIS 0.38.0 | 2,850,521 B（2.72 MiB） | `D805FB0D9F14C2ECD4E37813972BEEECD48E5BEEA10D6C93DEC8CEACC6F1D57E` |

## 4. 边界

- 只覆盖 6 个主页面，未覆盖命令面板、首启引导、下拉菜单展开态。
- “可访问名称”审计不等于真实屏幕阅读器（NVDA/Narrator）走查。
- 未做 400% 缩放。
- 没有 `aria-live` 播放/导入状态播报。
- 国际化仍未做。
