# 聆境 · Auralis — 安装、卸载与版本机制

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.11（M2.5 导入进度/健康刷新） |
| 日期 | 2026-10-26 |
| 状态 | 已验证（MSI/NSIS 各两轮） |
| 关联 | [Windows 兼容性](05-windows-compatibility.md) · [架构](02-architecture.md) · [里程碑](04-roadmap.md) |

---

## 1. 目标

1. **可安装**：同时产出 MSI 与 NSIS 安装包；NSIS 默认按当前用户安装，不要求管理员权限。
2. **可卸载**：标准“添加/删除程序”卸载入口，卸载前执行数据清理。
3. **少残留**：卸载后最多保留一个 `uninstall-meta.json` 元信息文件；不保留数据库、缓存、日志、WebView2 profile 或媒体副本。
4. **可重复**：多次安装/卸载不会叠加服务、驱动、音频设置或系统级后台任务。
5. **可升级**：应用升级保留用户数据；卸载与升级的清理逻辑严格区分。
6. **可回退**：数据库 schema 只向前迁移；旧版本拒绝打开更高版本数据库，而不是破坏数据。
7. **可追溯**：SemVer 版本在三处配置中同步，每个构建和修复都有版本与 CHANGELOG 记录。

---

## 2. 应用数据边界

所有正常运行时产生的数据都放在：

```text
%LOCALAPPDATA%\Auralis\
├─ data\auralis.db          # 设置、媒体索引、音效槽位（SQLite schema v2）
├─ meta\install.json        # 安装 ID、首次安装时间、最后版本
├─ cache\                   # 波形、封面、解码缓存
├─ logs\                    # 本地日志
├─ backups\                 # 数据库迁移备份
├─ webview2\                # WebView2 profile（由 WEBVIEW2_USER_DATA_FOLDER 指定）
└─ uninstall-meta.json      # 仅在卸载后保留
```

约束：

- **不复制原始音视频**：媒体库只保存路径与索引；用户素材的增删不由 Auralis 自动执行。
- **不写系统音频设置**：M1 只打开系统默认输出设备；不修改默认设备、不安装驱动/服务。
- **不安装后台服务**：托盘/自启动属于后续功能，且必须是可关闭的用户级选项。
- **WebView2 profile 自管**：启动前设置 `WEBVIEW2_USER_DATA_FOLDER` 到应用数据目录，避免把浏览数据留在其他位置。

安装目录与数据目录分离：程序文件位于 `%LOCALAPPDATA%\Programs\Auralis`，应用数据位于 `%LOCALAPPDATA%\Auralis`。程序文件由 MSI/NSIS 管理；数据目录由应用与卸载清理逻辑管理，清理逻辑不会触碰安装目录。

---

## 3. 安装包

| 项目 | NSIS | MSI |
| --- | --- | --- |
| 安装范围 | 当前用户（`currentUser`） | 当前用户（`perUser`，独立 WiX 模板） |
| 管理员权限 | 默认不需要 | 不需要（per-user） |
| 安装位置 | `%LOCALAPPDATA%\Programs\Auralis` | `%LOCALAPPDATA%\Programs\Auralis` |
| 卸载入口 | 安装目录 `uninstall.exe` + Windows 应用列表 | Windows Installer 标准卸载项 |
| 安装 Hook | `NSIS_HOOK_PREUNINSTALL` | per-user WiX 模板中的卸载清理 custom action |
| 数据清理 | 卸载前调用 `auralis.exe --uninstall-cleanup` | 同一清理命令 |
| 代码签名 | M4 前使用测试构建；公开发布必须签名 | 同左 |

### 3.1 安装配置

`src-tauri/tauri.conf.json`：

- `bundle.targets = ["msi", "nsis"]`
- NSIS：`installMode = "currentUser"`，语言为简体中文/英文。
- 使用 WebView2 bootstrapper；Windows 10 缺失运行时由安装器处理。
- 图标来自 `src-tauri/icons/`（由 `design/logo.png` 生成）。

### 3.2 卸载清理流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant I as MSI / NSIS 卸载器
    participant A as auralis.exe --uninstall-cleanup
    participant D as %LOCALAPPDATA%\Auralis
    U->>I: 卸载 Auralis
    I->>I: 结束正在运行的 Auralis（仅本应用）
    I->>A: 调用清理模式（程序文件尚在）
    A->>D: 删除 data / meta / cache / logs / backups / webview2
    A->>D: 清理旧的 identifier 数据目录
    A->>D: 写入唯一 uninstall-meta.json
    I->>I: 删除程序文件、快捷方式、卸载注册项
    I-->>U: 卸载完成
```

**保留文件**

```json
{
  "schemaVersion": 1,
  "product": "Auralis",
  "installId": "…",
  "version": "0.11.0",
  "uninstalledAtUnix": 0,
  "retained": "uninstall-meta.json"
}
```

该文件不包含音频、素材路径、媒体标题或账号信息，仅用于避免卸载后完全无法追溯并支持未来的安装诊断。

**升级不清理数据**：安装器 Hook 必须仅在真正卸载时执行，不得在升级/修复时删除数据。MSI 使用 `REMOVE="ALL"` 且排除升级条件的 custom action；NSIS 检查 `$UpdateMode`。

### 3.3 重复安装/卸载

- 卸载会删除本应用的程序与数据；再次安装创建新的安装 ID 与数据目录。
- 不注册 Windows 服务、不安装内核驱动、不加入全局音频策略。
- WebView2 Runtime 是共享系统组件；只在缺失时由安装器安装，卸载 Auralis 不卸载共享运行时。
- 不写 `HKLM` 音频相关键；NSIS 当前用户模式使用 HKCU 卸载信息。
- 安装/卸载测试至少重复两轮，检查数据目录只剩一个元信息文件、卸载项不重复、系统音频默认设备未变化。

---

## 4. 版本机制

### 4.1 版本源

| 位置 | 用途 |
| --- | --- |
| `package.json` | 前端、npm 包与构建版本的单一来源 |
| `src-tauri/tauri.conf.json` | Tauri 安装包、窗口与应用版本 |
| `src-tauri/Cargo.toml` | Rust 二进制/库版本 |
| `CHANGELOG.md` | 用户可见变更记录 |
| `docs/` | 规划版本与兼容性说明 |

`npm run version:set -- <semver|patch|minor|major>` 同步三处版本；`npm run version:check` 在 CI/构建前校验一致性。

### 4.2 规则

- 当前阶段：`0.11.0`（M2.5 导入进度/健康刷新）。
- **PATCH**：bug 修复、UI 溢出修复、兼容性修补，不改变数据 schema 与主要行为。
- **MINOR**：新增向后兼容功能或里程碑能力；数据库 schema 可增加，但必须提供迁移。
- **MAJOR**：不兼容的数据/配置变化；1.0 前尽可能避免。
- 每个开发批次：先确定目标版本 → 更新 `CHANGELOG.md` → 实现 → `npm run version:check` + 构建 + UI/安装检查 → 提交。
- 提交信息使用 Conventional Commits（`feat`、`fix`、`docs`、`chore`）。
- 发布版本必须有可复现的构建记录、安装包校验和与已知问题说明。

### 4.3 数据库兼容

- SQLite `PRAGMA user_version` 记录 schema；当前为 2（0.2.0 起；v1 自动迁移并创建 16 个槽位）。
- 只做向前迁移；迁移前自动备份（后续里程碑实现备份写入）。
- 如果数据库 schema 高于当前应用支持版本，拒绝写入并在 UI 显示“请升级 Auralis”，不降级覆盖。
- 设置读取具有容错：未知主题值回退 `system`；损坏的安装元信息重建，不阻塞启动。
- 旧版本应用数据在升级后保留；卸载才清理。
- M1 新增 `sounds`（媒体路径/时长/采样率/峰值）与 `soundboard_slots`（16 个槽位）表；原始文件不复制。

---

## 5. 开发与验收命令

```powershell
# 开发
npm install
npm run tauri:dev

# 质量检查
npm run version:check
npm run test
npm run build
npm run check
npm run ui:check

# 发布构建（生成 MSI + NSIS）
$env:CARGO_TARGET_DIR = "F:\dev\auralis-target"
npm run tauri:build

# 安装/卸载循环检查（构建完成后运行）
npm run install:smoke
```

### 5.1 发布前检查

- [ ] `npm run check` 通过。
- [ ] `npm run ui:check` 在 1024/1440/1920 与明暗主题下无横向溢出。
- [ ] MSI 与 NSIS 各完成两轮安装/卸载；卸载后只剩 `uninstall-meta.json`。
- [ ] 升级安装保留数据；卸载不删除用户媒体文件。
- [ ] 安装/卸载不改变默认音频设备，不新增服务或驱动。
- [ ] 版本三处一致，CHANGELOG 已更新。
- [ ] 干净 Windows 10/11 机器安装验证。
- [ ] 签名与 SmartScreen 检查（M4 起）。

---

## 6. 当前 M0 状态

- 已实现应用数据路径、SQLite schema v2、安装元信息、`--uninstall-cleanup`。
- 已配置 MSI + NSIS 目标：NSIS currentUser、MSI per-user，均安装到 `%LOCALAPPDATA%\Programs\Auralis`。
- MSI 使用 per-user WiX 模板，并在真正卸载时（排除升级/修复）运行清理 custom action。
- 已完成 MSI/NSIS 各两轮真实安装/卸载：安装目录删除，数据根只剩 `uninstall-meta.json`，无服务/驱动/注册项/快捷方式残留。
- M1 已接入默认输出、Symphonia 解码、音效板、全局热键与输出设备重建；M2 已接入媒体库列表/搜索/筛选/分配/移除、M2.1 分区/标签/FTS5、M2.2 批量整理/排序。双输出/采集仍属后续里程碑。
- 代码签名、自动更新不在 M0/M1 范围。


