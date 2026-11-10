# 聆境 · Auralis — M5 发布就绪（切片）

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.43.0 |
| 日期 | 2026-10-27 |
| 范围 | 发布清单、SHA-256 校验和、安装/卸载边界 |
| 结论 | 可复现发布清单已建立；签名、自动更新、Windows 10 真机未完成 |

## 1. 已建立

- `npm run release:manifest` 从 `artifacts/installers` 生成：
  - `release-manifest.json`
  - `SHA256SUMS.txt`
- 清单记录：
  - 版本、生成时间；
  - per-user 安装目录 `%LOCALAPPDATA%\Programs\Auralis`；
  - 数据目录 `%LOCALAPPDATA%\Auralis`；
  - 卸载残留 `uninstall-meta.json`；
  - 每个安装包的字节数与 SHA-256。
- 0.43.0 的 MSI/NSIS 与校验和已生成；卸载数据选择见 docs/41，诊断包见 docs/43，内置指南见 docs/45。

## 2. 验证

| 检查 | 结果 |
| --- | --- |
| 安装包 | MSI + NSIS |
| SHA-256 | 清单与 `Get-FileHash` 一致 |
| 安装/卸载 | 各两轮通过 |
| 卸载残留 | 仅 `uninstall-meta.json` |
| 版本一致性 | `npm run version:check` 通过 |

## 3. 未完成

- 没有 Authenticode 代码签名证书；安装包仍会触发 SmartScreen。
- 没有自动更新/回滚通道。
- 没有 Windows 10 22H2 真机回归。
- 没有 CI 产物签名、SBOM 或第三方依赖许可证汇总。
- 卸载数据选择仅应用内开关，安装器无交互页面。
