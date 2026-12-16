# 聆境 · Auralis — M5 内置新手指南 QA

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.49.0 |
| 日期 | 2026-11-26 |
| 范围 | 指南 PDF 随安装包、界面入口、系统 PDF 打开 |
| 结论 | PDF 已嵌入 exe 并随 MSI/NSIS 安装；首次打开释放到应用数据目录 |

## 1. 实现

- 指南 PDF 编译进 `auralis.exe`（`include_bytes!`），随 MSI/NSIS 一起安装，不需要额外下载。
- 两个入口：
  - 顶栏 `i` 按钮：打开新手使用指南；
  - 设置 → 版本与诊断 → **打开新手指南**。
- 打开逻辑：
  1. 优先查找安装资源；
  2. 缺失时把内置 PDF 释放到 `%LOCALAPPDATA%\com.auralis.desktop\guide\`；
  3. 调用 Windows `ShellExecuteW` 交给系统默认 PDF 程序。
- 新增 `user_guide_path` 命令用于自动验证，不启动 PDF 阅读器。
- 指南内容版本 0.49.0，共 18 页。

## 2. 验证

| 检查 | 结果 |
| --- | --- |
| 内置 PDF 大小 | 1,215,494 B |
| `user_guide_path` | 通过 |
| PDF 头 | `%PDF` |
| 安装资源缺失时释放 | 通过（`com.auralis.desktop\guide`） |
| 顶栏入口 | 桌面可见、浏览器隐藏 |
| 设置入口 | 桌面可用、浏览器禁用 |
| 卸载 | 指南副本随 identifier 目录清理 |
| UI 检查 | 37 views，0 failures |
| 200% 缩放 | 7 视图，0 failures |
| 安装卸载 | MSI/NSIS 各两轮通过 |

## 3. 安装包

| 包 | 大小 | SHA256 |
| --- | --- | --- |
| MSI 0.47.0 | 6,483,968 B（6.17 MiB） | `FDF5B9EE0DC1DB287C0A2C74378AAE529C429B10784C14450DFF565018228645` |
| NSIS 0.47.0 | 5,381,067 B（5.12 MiB） | `BD52F879AB35A58B14FC03C82C44BEFEC73B845594555062535EED4E8AE8518E` |

## 4. 边界

- PDF 在 exe 内，不在安装目录单独可见；首次打开才释放副本。
- 依赖系统默认 PDF 阅读器；没有阅读器时设置页会显示错误。
- 教程内容随版本编译，更新指南需要重新发版。
- 安装包因此增大约 1.1 MB（指南）+ 1.3 MB（VB-CABLE）。
