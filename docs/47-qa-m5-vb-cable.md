# 聆境 · Auralis — M5 内置 VB-CABLE QA

| 项目 | 内容 |
| --- | --- |
| 版本 | 0.44.0 |
| 日期 | 2026-11-26 |
| 范围 | 官方 VB-CABLE Pack46 内置、检测、提权安装、声明 |
| 结论 | 官方包已内置并可由设置页启动；实际驱动安装需 UAC + 重启，未在本机自动执行 |

![设置页 VB-CABLE 入口](assets/vb-cable.png)

## 1. 许可依据

VB-Audio 官方许可允许把 **标准版 VB-CABLE 原样（AS IS）** 随应用分发，也允许内嵌安装，但必须保持 donationware 模式，并标明来源与捐赠入口。

本项目遵守：

- 原样嵌入官方 `VBCABLE_Driver_Pack46.zip`，不修改、不重新打包驱动；
- UI 明确标注 **VB-CABLE by VB-Audio · Donationware · vb-cable.com**；
- 提供官方页面/捐赠入口；
- 不内嵌 A+B / C+D（官方禁止随其他产品分发）；
- 企业/机构部署需按 VB-Audio 许可购买授权。

## 2. 实现

- 包：`VBCABLE_Driver_Pack46.zip`
  - 1,324,680 B
  - SHA256 `BC44E8974191A5A2427D6C979E2DAB08DBB09925F3F435DFA2F0BA3E45B6EB90`
- 包编译进 `auralis.exe`，随 MSI/NSIS 安装。
- 设置 → 虚拟音频设备：
  - 检测 `CABLE Input` / `CABLE Output`；
  - 缺失时显示“安装 VB-CABLE”；
  - 点击后释放包到 `%LOCALAPPDATA%\com.auralis.desktop\vb-cable\`；
  - 用 `tar` 解压官方包；
  - `ShellExecuteW("runas")` 启动官方 `VBCABLE_Setup_x64.exe`，触发 UAC；
  - 提示安装完成后重启，再回来重新检测。
- 已检测到 CABLE 时显示“已安装”，不重复启动安装。
- 不静默安装，不修改驱动，不自动重启。

## 3. 验证

| 检查 | 结果 |
| --- | --- |
| 官方包大小/头 | 通过（ZIP） |
| 解压 `VBCABLE_Setup_x64.exe` | 通过（单元测试） |
| UI 检测 | 已安装/缺失分支 |
| UAC 启动 | 代码路径已接入，未在本机批准 |
| 实际驱动安装 | 未执行（需干净 VM + UAC + 重启） |
| UI 检查 | 37 views，0 failures |
| 200% 缩放 | 7 视图，0 failures |
| 安装卸载 | MSI/NSIS 各两轮通过 |

## 3.1 安装包

| 包 | 大小 | SHA256 |
| --- | --- | --- |
| MSI 0.44.0 | 6,275,072 B（5.98 MiB） | `23EA5219A40B4090F80B7FF93B5921DC3ADBB763B7E06EFCB3C4699BB53FA725` |
| NSIS 0.44.0 | 5,220,691 B（4.98 MiB） | `BBF7405CD3A531827EC23BC5F8E0334D5E7395E3A015882C726C36820827D3D7` |

## 4. 边界

- 驱动安装需要管理员权限和重启；Auralis 本身仍为 per-user。
- 杀毒软件/驱动签名策略可能拦截；需要错误提示与支持流程。
- 卸载 Auralis 不卸载 VB-CABLE，避免影响用户其他音频软件。
- 需要干净 Windows 10/11 虚拟机做安装/失败回滚/重复安装验证。
- 专业部署需 VB-Audio 许可证。
