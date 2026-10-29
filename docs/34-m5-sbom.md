# 聆境 · Auralis — M5 SBOM

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.34.0 |
| 日期 | 2026-10-27 |
| 格式 | CycloneDX 1.5 JSON |
| 结论 | 可复现 SBOM 已生成；签名/许可证完整性与 Windows 10 真机仍未完成 |

## 1. 已实现

- `npm run sbom` 读取：
  - `package-lock.json` 的 npm 包；
  - `src-tauri/Cargo.lock` 的 crate。
- 输出 `artifacts/sbom/auralis-sbom.json`：
  - application 元数据；
  - 635 个组件（85 npm、550 cargo）；
  - purl：`pkg:npm/...` / `pkg:cargo/...`；
  - 去重并按 purl 排序。
- npm 条目若 lockfile 带 license 字段则写入；Cargo 条目暂不带许可证字段。

## 2. 验证

| 检查 | 结果 |
| --- | --- |
| 生成命令 | `npm run sbom` |
| 组件数 | 633 |
| npm | 85 |
| cargo | 550 |
| 输出大小 | 约 99 KB |
| 可解析 | JSON 合法、可直接被 CycloneDX 工具读取 |

## 3. 边界

- 不是 SPDX；没有文件级哈希/依赖关系图。
- Cargo 许可证未补全，不能当作法律合规清单。
- 没有 SBOM 签名或发布通道内的自动生成。
- 未包含运行时第三方驱动（VB-Cable 等）。
