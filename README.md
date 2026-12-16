# 聆境 · Auralis

<img src="design/logo.svg" width="72" height="72" alt="Auralis 黑白工业印花 Ψ× 图标">

> 本机音效播放 × 音频路由工作台。
>
> **开黑时把语音包/BGM 送进游戏语音；直播或会议时把系统声/应用声送进麦克风；也可以把应用 A 的声音转给应用 B。**

[![当前版本](https://img.shields.io/badge/release-v0.49.0-2EA44F)](https://github.com/Majiko-Z/auralis/releases/tag/v0.49.0)
[![平台](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-5B8CFF)](#系统要求)
[![CI](https://github.com/Majiko-Z/auralis/actions/workflows/ci.yml/badge.svg)](https://github.com/Majiko-Z/auralis/actions/workflows/ci.yml)

## 下载

**[→ 下载最新版](https://github.com/Majiko-Z/auralis/releases/latest)**

当前版本 **0.49.0** 已发布，下面三个固定直链已校验可下载：

- [NSIS 安装包（推荐）](https://github.com/Majiko-Z/auralis/releases/download/v0.49.0/Auralis_0.49.0_x64-setup.exe) · 5.4 MB
- [MSI 安装包](https://github.com/Majiko-Z/auralis/releases/download/v0.49.0/Auralis_0.49.0_x64_en-US.msi) · 6.5 MB
- [SHA256SUMS.txt](https://github.com/Majiko-Z/auralis/releases/download/v0.49.0/SHA256SUMS.txt)

安装包发布在 **GitHub Releases**，不在 Git 仓库正文里。

| 文件 | 用途 |
| --- | --- |
| `Auralis_<版本>_x64-setup.exe` | NSIS 安装包，当前用户安装，推荐普通用户使用 |
| `Auralis_<版本>_x64_en-US.msi` | MSI 安装包，适合批量部署或需要 MSI 的环境 |
| `SHA256SUMS.txt` | 安装包校验值 |

- 当前版本：**0.49.0**
- 支持系统：Windows 10 / Windows 11 x64
- 安装目录：`%LOCALAPPDATA%\Programs\Auralis`
- 数据目录：`%LOCALAPPDATA%\Auralis`

> 安装包目前**没有代码签名**，Windows SmartScreen 可能提示“未知发布者”。确认下载来源为 `github.com/Majiko-Z/auralis` 后，选择“更多信息”→“仍要运行”。

---

## 它是什么

Auralis 不是只有“点一下放音效”的音效播放，它把三件事放在一个本地应用里：

1. **16 槽位音效播放**
   导入本地音频，点击或按热键立即播放；32 路同时混音；支持叠加播放。
2. **音乐播放器式播放控制**  
   音效播放内置 NOW PLAYING：拖动进度、暂停/继续、上一首/下一首、停止当前、连续播放。
   音乐库顶部“播放全部”按当前筛选结果建立队列，支持上一首/暂停/下一首/停止/连续播放。
3. **音频路由**  
   主输出、语音输出、系统回环、应用音频转发；把 Auralis 的混音送到扬声器、OBS、会议，或通过虚拟音频线送进游戏语音/聊天软件的麦克风。

所有素材只引用本地路径；不上传、不登录、不依赖云端。导入的音频只保存在本机 SQLite 索引中。
支持 MP3/FLAC 标签与封面、文件变化自动重扫、MP4/MOV/MKV 视频音轨、跨页面播放队列和简体中文/English 界面。

设置 → 启动与后台可开启开机启动；登录后最小化到托盘，卸载会删除该启动项。关闭窗口/Alt+F4 仍正常退出。

![音效播放与播放控制](docs/assets/transport.png)

---

## 首次使用：3 步

### 1. 安装 Auralis

运行 `Auralis_<版本>_x64-setup.exe`，按向导安装并启动。

### 2. 安装虚拟音频线（要“送进其他应用”才需要）

打开：

**设置 → 音频设备 → 虚拟音频线 → 安装 VB-CABLE**

- Auralis 已内置官方 VB-CABLE 安装器；
- 点击后需要 **UAC 管理员权限**；
- 安装完成后按提示**重启 Windows**；
- 回到设置页应看到 `CABLE Input` / `CABLE Output`。

如果只在本机扬声器播放，跳过这一步即可。

### 3. 配置“播放到其他软件”

在 Auralis：

- **语音输出**：选择 `CABLE Input (VB-Audio Virtual Cable)`；
- 打开**语音输出**；
- 在目标应用（Discord、CS2、Valorant、OBS、会议软件等）的麦克风输入中选择：
  `CABLE Output (VB-Audio Virtual Cable)`。

```
Auralis 主输出  ──→ 你的耳机 / 扬声器
Auralis 语音输出 ──→ CABLE Input
                        │
                    VB-CABLE
                        │
CABLE Output ──→ 游戏 / 聊天 / 直播 / 会议软件的麦克风
```

> **不要接反**：Auralis 输出选 `CABLE Input`，目标应用麦克风选 `CABLE Output`。

---

## 使用场景

下面按真实使用方式分别说明。

### 场景一：Soundpad 式音效/语音包送进游戏语音

**适合**：CS2、Valorant、PUBG、Discord、KOOK、TeamSpeak、微信语音等。

操作：

1. 完成上面的 VB-CABLE 配置：语音输出 `CABLE Input`，游戏或聊天软件麦克风 `CABLE Output`。
2. 打开 **音效播放** → 点击空槽位或 **导入音频**，导入音效、语音包、搞笑片段。
3. 点击槽位播放，或使用页面快捷键：
   - 第一排：`1` `2` `3` `4`
   - 第二排：`Q` `W` `E` `R`
   - 第三排：`A` `S` `D` `F`
   - 第四排：`Z` `X` `C` `V`
4. 需要后台/失焦触发：到 **设置 → 全局快捷键** 为槽位录制组合键（默认 `Ctrl+Alt+槽位键`）；最小化窗口后仍可触发。
5. 在语音软件里把自己的麦克风设为 `CABLE Output`，音效就会像“你对着麦克风播放”一样进入语音频道。

注意事项：

- 先戴耳机调试，避免扬声器回声；
- 如果游戏/语音软件把麦克风设为独占模式，关闭独占模式后重试；
- `CABLE Input` 与 `CABLE Output` 是一对虚拟线，不要把两端选反；
- 关闭音效播放“发送到语音输出”时只在本机播放，不会送进语音软件。

### 场景二：开黑/BGM/整活：连续播放一列表

**适合**：开黑时按顺序播放语音包、BGM、整活片段。

操作：

1. 把要连续播放的音频放进音效播放槽位，顺序就是队列顺序。
2. 点击第一首。
3. 在 **NOW PLAYING** 中：
   - 拖动进度条跳转；
   - 暂停/继续；
   - 上一首/下一首；
   - 停止当前。
4. 需要播完自动接下一首时，打开 **连续播放**。
5. 语音输出仍然送到 `CABLE Input`，游戏/聊天软件从 `CABLE Output` 接收。

> 队列范围是当前音效播放的 16 个槽位，不是整个音乐库。需要“整张专辑”时，先把曲目放进音效播放槽位。

### 场景三：直播 / 会议：把系统声音或 Auralis 混音送进去

**适合**：OBS、Bilibili 直播、腾讯会议、Zoom、Teams、Discord 直播。

方式 A：让 OBS 直接抓 Auralis 的声音

- OBS → 来源 → 音频输入采集 → 选择 `CABLE Output`；
- 或使用“应用音频采集”选择 Auralis / 目标应用（随 OBS 版本与 Windows 版本而定）；
- 同时在 OBS 中只保留一条音频路径，避免重复。

方式 B：把系统声音送进会议麦克风

1. 设置 → 音频设备 → 语音输出选择 `CABLE Input`；
2. 设置 → 系统声音 → 打开“系统声音发送到语音输出”，设置音量/延迟；
3. 会议软件麦克风选择 `CABLE Output`；
4. 需要麦克风原声时，把系统声音路由关闭或降低音量，避免把 Auralis 自己回采进去。

**回授风险**：系统回环采集的是 Windows **默认输出**。如果 Auralis 主输出也在同一个默认输出设备，系统回环会再次采到 Auralis 自己的声音，形成循环。解决：

- 把 Auralis 主输出切到另一副耳机/设备；
- 或改用 **应用音频转发** 只采目标应用；
- 或调低系统声音/关闭系统声音路由；
- 一旦听到重复、啸叫或延迟回声，立即静音系统声音路由。

### 场景四：应用 A 的声音送到应用 B

**适合**：把浏览器/音乐软件/游戏 A 的声音送进另一款聊天或直播软件 B。

前提：Windows 11 22H2（Build 22621）或更高版本，A 必须在实际播放声音。

操作：

1. **应用音频转发** → 选择源应用 A；
2. A 正常播放音频；
3. 设置 → 语音输出 → `CABLE Input`，启用语音输出；
4. 采集路由选择 **仅语音 / voice**；
5. 应用 B 的麦克风选择 `CABLE Output`。
6. 添加后会保存配置；Auralis 重启后，只要应用 A 还在运行，会自动恢复。

```
应用 A 播放 ──→ Auralis 应用音频转发 ──→ 语音输出 ──→ CABLE Input
                                                     │
                                                 VB-CABLE
                                                     │
                                      CABLE Output ──→ 应用 B 麦克风
```

注意：

- Windows 10 没有应用级回环，只能用 **系统回环** 或 **音效播放**；
- 应用 A 退出或没有声音时，采集不会凭空产生声音；
- 应用 A 重启后需要在“应用音频转发”中重新绑定；
- 目标应用 B 只能是“从虚拟麦克风取声”，Auralis 不会向任意进程注入音频。

### 场景五：当音乐播放器用：进度、暂停、下一首

**适合**：播放长音频、音乐、整段语音、现场 BGM。

操作：

1. 把音频导入音效播放槽位；
2. 点击播放；
3. 使用音效播放顶部 **NOW PLAYING**：
   - 进度条：拖动跳转；
   - 暂停/继续；
   - 上一首/下一首：按槽位顺序；
   - 停止当前：只停当前曲目；
   - 连续播放：当前曲目结束后自动播放下一个占用槽位。

说明：

- 暂停和进度跳转同时作用于主输出与语音输出；
- 多路叠加播放仍保留，播放控制只作用于“当前曲目”；
- 移除了旧的 5 分钟硬上限；
- 解码内存上限 512 MB，约 20–25 分钟 48 kHz 立体声；
- 超长整场录音/几小时混音目前仍建议用外部播放器；流式解码未实现。

### 场景六：只在本机播放（不装虚拟声卡）

**适合**：自己听提示音、音效、音乐，不需要送进任何应用。

操作：

1. 跳过 VB-CABLE；
2. 设置 → 音频设备 → 主输出选择耳机/扬声器；
3. 关闭“发送到语音输出”；
4. 音效播放播放。

这条路径不需要管理员权限，也不安装驱动。

### 场景七：整理素材库、搜索和批量操作

**适合**：素材很多，需要找语音包、按分区管理、批量打标签。

- **音乐库**：查看全部素材，按标题/路径搜索；
- 支持已分配/未分配/缺失筛选；
- 扁平分区、标签、分区+标签组合筛选；
- 多选、全选可见、批量移动/加标签/移除；
- 列表/表格/卡片视图；
- 缺失文件可以重新定位，保留分区/标签/槽位；
- SHA-256 重复文件检测。

> 批量移除只删除索引和槽位引用，**不会删除原始音频文件**。

### 场景八：排查“为什么对方听不到”

1. 检查 Auralis 设置 → 语音输出是否为 `CABLE Input`，是否已启用；
2. 检查目标应用麦克风是否为 `CABLE Output`；
3. 检查音效播放“发送到语音输出”是否开启；
4. 在语音应用的“麦克风测试”里观察电平；
5. 如果是系统声音，确认系统声音路由已打开，且系统回环没有采到自己；
6. 检查 Windows 输入设备是否被其他软件独占；
7. 设置 → 版本与诊断 → 导出诊断包，查看设备/路由状态（不包含音频内容）。

---

## 路由速查表

| 目标 | 主输出 | 语音输出 | 目标应用麦克风 | 是否要 VB-CABLE |
| --- | --- | --- | --- | --- |
| 自己听音效 | 耳机/扬声器 | 关闭 | — | 否 |
| Soundpad 式送进游戏语音 | 耳机/扬声器 | `CABLE Input` | `CABLE Output` | 是 |
| BGM/语音包连续播放 | 耳机/扬声器 | `CABLE Input` | `CABLE Output` | 是 |
| 系统声送进会议 | 另一副耳机/设备 | `CABLE Input` | `CABLE Output` | 是 |
| 应用 A → 应用 B | 任意 | `CABLE Input` | 应用 B 选 `CABLE Output` | 是 |
| 直播给 OBS | 任意 | `CABLE Input` | OBS 音频输入选 `CABLE Output` | 是 |

---

## 系统要求与能力边界

**系统**

- Windows 10 / Windows 11 x64；
- 应用级采集：Windows 11 22H2（Build 22621）或更高；
- 系统回环和音效播放：Windows 10/11 均可用；
- 不需要联网，不需要账号，不需要云端。

**明确不支持**

- 直接在 Auralis 里选择“某个进程”作为输出目标：不支持；必须经虚拟音频线；
- 不装虚拟音频线时，把声音直接送进另一个应用的麦克风：不支持；
- 不同应用分别送到不同目标：当前只有一个语音输出，需要多路请配合 VoiceMeeter/多块虚拟线；
- 超长音频的流式播放：未实现；
- 自动更新、代码签名、Windows 10 真机验证：尚未完成；
- 任意第三方插件的音频注入或进程内捕获：不支持。

Auralis 不捆绑 A+B / C+D 版 VB-CABLE；只按 VB-Audio 许可原样内置标准版 VB-CABLE。VB-CABLE 是 VB-Audio 的 donationware，详见 [VB-Audio Licensing](https://vb-audio.com/Services/licensing.htm)。企业/机构部署需要按 VB-Audio 的要求取得授权。

---

## 快捷键

> 快捷键可以在 **设置 → 全局快捷键** 为每个槽位单独录制；窗口最小化后仍在后台生效。关闭窗口/Alt+F4 会退出程序。

| 操作 | 键 |
| --- | --- |
| 播放槽位 1–4 | `1` `2` `3` `4` |
| 播放槽位 5–8 | `Q` `W` `E` `R` |
| 播放槽位 9–12 | `A` `S` `D` `F` |
| 播放槽位 13–16 | `Z` `X` `C` `V` |
| 全局触发槽位 | 在设置中自定义；默认 `Ctrl+Alt+槽位键` |
| 命令面板/全局搜索 | `Ctrl+K` |
| 退出命令面板 | `Esc` |

---

## 常见问题

**Q：安装时 SmartScreen 说未知发布者？**  
A：当前构建没有 Authenticode 签名；确认来源是 GitHub Release 后继续。

**Q：为什么语音软件里没有声音？**  
A：最常见是 `CABLE Input` / `CABLE Output` 选反，或没有打开“发送到语音输出”。先按“场景八”逐项检查。

**Q：游戏里能听到自己说话的回声？**  
A：目标应用里又开了“监听此设备”，或 Auralis 主输出与系统回环默认输出相同。关掉播放设备监听，或换一个主输出设备。

**Q：只放音效，不需要虚拟声卡，可以吗？**  
A：可以。主输出直接选耳机/扬声器，关闭语音输出即可。

**Q：为什么应用音频转发在 Windows 10 上不可用？**
A：应用级回环要求 Windows 11 22H2+；Windows 10 使用系统回环或音效播放。

**Q：音效播放能像音乐播放器一样拖进度吗？**
A：可以。0.45 起音效播放顶部有 NOW PLAYING，支持进度、暂停、上一首/下一首和连续播放。

---

## 编译指南

### 环境准备

在 Windows 10/11 x64 上准备：

| 依赖 | 要求 |
| --- | --- |
| Node.js | 24.x（CI 使用 Node 24） |
| Rust | stable，`x86_64-pc-windows-msvc` |
| Visual Studio Build Tools | 2022，安装“使用 C++ 的桌面开发”与 Windows SDK |
| WebView2 Runtime | Windows 11 已内置；Windows 10 可能需要安装 |
| Git | 任意近期版本 |

NSIS / WiX 由 Tauri 构建工具在首次构建时下载，通常无需手动安装。

### 获取代码并构建

```powershell
git clone https://github.com/Majiko-Z/auralis.git
cd auralis
npm ci

# 开发运行（带 Tauri 后端）
npm run tauri:dev
```

如果只需要看前端界面：

```powershell
npm run dev
```

### 测试与检查

```powershell
npm run check          # 版本一致性 + Vitest + TypeScript + Vite 构建
npm run ui:check       # 浏览器 UI 溢出/视图检查
npm run ui:zoom        # 200% 缩放检查
```

Rust 侧：

```powershell
cd src-tauri
cargo fmt --check
cargo test
cargo clippy --all-targets -- -D warnings
```

### 构建安装包

```powershell
npm run tauri:build
```

默认产物：

```text
src-tauri/target/release/bundle/msi/Auralis_<版本>_x64_en-US.msi
src-tauri/target/release/bundle/nsis/Auralis_<版本>_x64-setup.exe
```

如果设置了自定义 `CARGO_TARGET_DIR`，把路径中的 `src-tauri/target` 换成该目录。

构建时会自动：

- 把新手 PDF 编译进 exe；
- 把官方 VB-CABLE Pack46 编译进 exe；
- 生成 MSI 与 NSIS 安装包。

安装包不会被 Git 跟踪（`artifacts/` 已在 `.gitignore` 中），发布时请附加到 GitHub Release，而不是提交进仓库。

### 可选：发布前自动回归

```powershell
npm run desktop:check   # 需要已构建的 release exe；会启动真实 Tauri/WebView2
npm run install:smoke   # 需要已构建的 MSI/NSIS；真实安装/卸载回归
npm run restore:check   # 重启后验证应用音频转发配置自动恢复
npm run startup:check   # 普通启动可见、--minimized 启动隐藏
npm run i18n:check      # 英文界面无中文残留、语言切换往返
npm run a11y:check      # axe：中英文 × 明暗主题 × 6 个页面
npm run release:manifest
npm run sbom
```

`desktop:check` 使用 WebView2 远程调试端口 `9333`。如果本机有其他 Tauri 应用占用了该端口，先关闭它。

### 版本号与变更记录

发布前同步版本号：

```powershell
npm run version:set -- 0.49.1
```

然后：

1. 更新 `CHANGELOG.md`；
2. 运行 `npm run version:check`；
3. 提交并打标签；
4. 构建并上传安装包。

---

## 发布到 GitHub Releases（下载链接）

GitHub 的安装包不放在仓库文件树里，而是放在 **Releases → Assets**。这样 README 可以使用稳定的“最新版下载”链接。

### 方式 A：自动发布（推荐，使用仓库内工作流）

仓库已包含 `.github/workflows/release.yml`。推送形如 `vX.Y.Z` 的标签时，它会：

1. 在 Windows runner 上执行 `npm ci`；
2. 执行 `npm run tauri:build`；
3. 创建/更新 GitHub Release；
4. 上传 MSI、NSIS 安装包。

流程：

```powershell
npm run version:set -- 0.49.1
# 更新 CHANGELOG.md
npm run version:check

git add -A
git commit -m "release: v0.49.1"
git tag -a v0.49.1 -m "Auralis 0.49.1"
git push origin main --tags
```

推送后打开仓库的 **Actions → Release** 等待完成即可。完成后：

- 最新版页面：`https://github.com/Majiko-Z/auralis/releases/latest`
- 资源直链：`https://github.com/Majiko-Z/auralis/releases/download/v0.49.1/Auralis_0.49.1_x64-setup.exe`
- MSI 直链：`https://github.com/Majiko-Z/auralis/releases/download/v0.49.1/Auralis_0.49.1_x64_en-US.msi`

> 首次发布当前 `0.45.1` 时，如果标签早于工作流提交，请用方式 B 手动创建 Release；或先发一个更高的补丁版本。

### 方式 B：手动发布（当前 0.45.1 可直接用）

1. 本地完成构建：`npm run tauri:build`；
2. 打开 GitHub 仓库 → **Releases** → **Draft a new release**；
3. 选择或创建 tag，例如 `v0.45.1`；
4. 填写标题 `Auralis 0.45.1`，正文从 `CHANGELOG.md` 复制并补充下载说明；
5. 把以下文件拖到 **Attach binaries**：
   - `Auralis_0.45.1_x64-setup.exe`
   - `Auralis_0.45.1_x64_en-US.msi`
   - `SHA256SUMS.txt`
6. 点击 **Publish release**。

完成后，GitHub 会自动生成 Assets 下载链接；`releases/latest` 会跳转到最新发布的版本。

### GitHub Release 约定

- 不把 `.msi` / `.exe` / `artifacts/` 提交进 Git；二进制只放在 Release Assets；
- tag 使用 `vX.Y.Z`，必须与 `package.json`、`Cargo.toml`、`tauri.conf.json` 一致；
- 同一个版本不要静默替换已有安装包；修复后发新的补丁版本；
- Release 正文写清楚版本、变更、校验值和已知限制；
- 每个安装包附 `SHA256SUMS.txt`；
- 不要删除已经发布的旧版本，除非确认无人依赖；
- 自动工作流使用仓库自带的 `GITHUB_TOKEN`，需要 `contents: write` 权限。

更细的发布步骤见 [docs/RELEASE.md](docs/RELEASE.md)。

---

## 文档

| 文档 | 内容 |
| --- | --- |
| [开发者文档](docs/DEVELOPER.md) | 架构、里程碑、测试、历史 README（内部维护） |
| [详细使用手册 PDF](docs/manual/Auralis-使用手册.pdf) · [Release 下载](https://github.com/Majiko-Z/auralis/releases/download/v0.49.0/Auralis-user-manual-zh-CN.pdf) | 29 页完整手册：界面、快捷键、音乐库、A→B、排障 |
| [新手使用指南 PDF](docs/guide/Auralis-新手使用指南.pdf) | 18 页快速入门，已内置到安装包 |
| [发布与下载链接](docs/RELEASE.md) | GitHub Release 手动/自动发布、校验和、直链格式 |
| [安装、卸载与版本](docs/06-installation-and-versioning.md) | MSI/NSIS、数据清理、SemVer |
| [Windows 兼容性](docs/05-windows-compatibility.md) | Win10/Win11 能力矩阵 |
| [音效播放播放控制](docs/49-qa-m5-soundboard-transport.md) | 进度/暂停/队列/时长限制 |
| [内置 VB-CABLE](docs/47-qa-m5-vb-cable.md) | 官方包校验、UAC 安装与许可 |
| [全局快捷键](docs/51-qa-m6-global-hotkeys.md) | 每槽位自定义、录制、后台触发 |
| [UI 简化与应用音频转发](docs/53-qa-m6-ui-simplification.md) | 页面改名、输出选择、A→B 持久化 |
| [UI 简化交叉审查](docs/54-m6-ui-simplification-cross-review.md) | 术语、采集恢复与风险 |
| [音乐库队列与开机启动](docs/55-qa-m7-library-queue-and-startup.md) | 播放全部、连续播放、自启与卸载清理 |
| [元数据、英文界面与读屏](docs/57-qa-m8-metadata-i18n-a11y.md) | MP3/FLAC 标签封面、视频音轨、重扫、英文、axe |
| [英文与读屏交叉审查](docs/58-m8-metadata-i18n-cross-review.md) | 英文/读屏边界、后端错误与视频限制 |
| [队列与启动交叉审查](docs/56-m7-library-queue-and-startup-cross-review.md) | 队列边界、窗口可见性与注册表残留 |
| [全局快捷键交叉审查](docs/52-m6-hotkeys-cross-review.md) | 冲突、关闭行为与托盘边界 |
| [完整 QA 与交叉审查](docs/) | 各里程碑的质量记录 |

运行时也可以在应用内打开新手 PDF：

- 顶栏 `i` 按钮；
- 设置 → 版本与诊断 → **打开新手指南**。

---

## 许可

本项目采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)**。

- 允许个人学习、研究、实验、私人娱乐、爱好项目，以及非营利组织/教育/公共研究等非商业用途；
- **不得商业使用**；
- **对项目的修改版、衍生作品同样不得商业使用**；修改、改名、重新打包、闭源分发都不能绕过此限制；
- 商业授权需要作者另行书面许可，可通过 GitHub 仓库主页联系；
- 中文摘要见 [LICENSE.zh-CN.md](LICENSE.zh-CN.md)，另见 [非商业声明](NOTICE.md)；摘要仅供理解，法律文本以 [LICENSE](LICENSE) 英文原文为准。

图标字形轮廓基于 Noto Serif SC（希腊 `Ψ`）与 Noto Sans SC（拉丁 `×` 与微排版），不含中文字形，遵循 SIL Open Font License 1.1；详见 [设计许可说明](design/licenses/README.md)。

内置的 VB-CABLE 由 VB-Audio 提供，遵循 VB-Audio 的分发许可与 donationware 模式。Auralis 的源代码许可与 VB-CABLE 的许可相互独立。
