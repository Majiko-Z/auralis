# 聆境 · Auralis — M5 卸载数据选择 QA

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.41.0 |
| 日期 | 2026-10-31 |
| 范围 | 卸载时保留/清除媒体库与设置 |
| 结论 | 应用内偏好可控制清理范围；安装器本身仍不弹选择页 |

## 1. 行为

- 设置 → 安装与卸载 → **卸载时保留数据** 开关。
- 默认关闭：
  - 卸载清理删除数据、缓存、日志、WebView2；
  - 只保留 `uninstall-meta.json`。
- 开启后：
  - 立即写入 `%LOCALAPPDATA%\Auralis\uninstall-preference.json`；
  - 卸载时保留 `data`、`meta`、`backups`；
  - 删除 `cache`、`logs`、`webview2` 与 WebView2 identifier 目录；
  - `uninstall-meta.json` 标记 `retained=user-data`、`keptUserData=true`。
- 重装后可继续读取原 SQLite 媒体库与设置。

## 2. 验证

| 检查 | 结果 |
| --- | --- |
| 默认清理 | 只留 `uninstall-meta.json`（安装回归） |
| 偏好文件 | 设置开关写入 `uninstall-preference.json` |
| 保留分支 | `data`/`meta`/`backups` 保留，缓存/日志/WebView2 删除 |
| 设置 UI | `role=switch`、`aria-checked`、浏览器禁用 |
| 安装回归 | MSI/NSIS 各两轮（默认路径） |
| 卸载残留 | 默认仅 `uninstall-meta.json` |
| 保留分支实测 | `data/auralis.db` 保留，`cache`/`logs` 删除，`keptUserData=true` |
| 恢复默认 | 删除偏好后清理回到仅 `uninstall-meta.json` |

## 2.1 安装包

| 包 | 大小 | SHA256 |
| --- | --- | --- |
| MSI 0.41.0 | 3,891,200 B（3.71 MiB） | `3730DB0F2C154A6353360D1AD47F1B1660E1731D6DB142ECBF54CC584B23BC31` |
| NSIS 0.41.0 | 2,852,361 B（2.72 MiB） | `265915654272B136820FBFFDF78A1774A186B80FA7CD89BDE315887BA8074A6F` |

## 3. 边界

- 安装器/系统“应用和功能”卸载不会弹出保留/清除选择页；必须在卸载前于应用内设置。
- 偏好文件本身在清除分支会被删除；在保留分支保留。
- 如果用户删除偏好文件，行为回到默认清除。
- 保留数据包含媒体库路径引用、分区/标签、设置；不包含原始音频文件。
- 没有为“保留数据”增加密码/加密保护，仍是当前用户本地文件。
