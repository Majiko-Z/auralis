# 发布与下载链接

本文说明如何把 Auralis 的编译产物按照 GitHub 的方式发布，并得到可分享的下载链接。

> Auralis 的安装包**不放进 Git 仓库**。仓库只保存源码、文档和构建配置；`.msi` / `.exe` 作为 GitHub Release 的 Assets 上传。`artifacts/` 已在 `.gitignore` 中。

## 1. 当前版本产物（0.48.0）

本地构建产物位于：

```text
artifacts/installers/
├─ Auralis_0.48.0_x64_en-US.msi
├─ Auralis_0.48.0_x64-setup.exe
├─ release-manifest.json
└─ SHA256SUMS.txt
```

| 文件 | 大小 | SHA256 |
| --- | --- | --- |
| `Auralis_0.48.0_x64_en-US.msi` | 6,455,296 B | `0F385EA9DC305B6513193CDFA96FBF8D7C139B4C4BBFFFB82EE7C6C2098305DD` |
| `Auralis_0.48.0_x64-setup.exe` | 5,354,334 B | `4FA96733AEE941B2E232E07CFCD43951EABD3B7935478CF208D10E3294E281E6` |
| `Auralis-user-manual-zh-CN.pdf` | 1,726,725 B | `7B81BBFDD3555F339CFC8E1FC4FB6BCA69500BDA4B839FAD754E68B3B9C2C280` |

**0.48.0 已发布**：<https://github.com/Majiko-Z/auralis/releases/tag/v0.48.0>。下面的直链已生效。

## 2. 手动发布（其他版本或重新发布）

> 0.48.0 已在 GitHub 发布，本节用于后续版本手动发布，或在自动工作流不可用时兜底。

1. 在本地确认构建产物存在：

   ```powershell
   npm run tauri:build
   ```

2. 打开 GitHub 仓库：

   <https://github.com/Majiko-Z/auralis/releases>

3. 点击 **Draft a new release**。

4. 在 **Choose a tag** 创建 `v0.48.0`（或选择已有标签）。

5. 标题填：

   ```text
   Auralis 0.48.0
   ```

6. 正文至少包含：
   - 版本号与日期；
   - 从 `CHANGELOG.md` 复制的变更；
   - 已知限制（未签名、VB-CABLE 需要 UAC/重启、512 MB 解码上限等）；
   - 校验值。

7. 把以下文件拖进 **Attach binaries**：

   - `Auralis_0.48.0_x64-setup.exe`
   - `Auralis_0.48.0_x64_en-US.msi`
   - `SHA256SUMS.txt`

8. 勾选 **Set as the latest release**，点击 **Publish release**。

发布后 GitHub 会生成 Assets 下载区。

### 下载链接格式

稳定最新版：

```text
https://github.com/Majiko-Z/auralis/releases/latest
```

指定版本安装包：

```text
https://github.com/Majiko-Z/auralis/releases/download/v0.48.0/Auralis_0.48.0_x64-setup.exe
https://github.com/Majiko-Z/auralis/releases/download/v0.48.0/Auralis_0.48.0_x64_en-US.msi
```

规则：

```text
https://github.com/<owner>/<repo>/releases/download/<tag>/<asset-name>
```

## 3. 自动发布（推荐用于后续版本）

仓库包含 `.github/workflows/release.yml`：

- 触发条件：推送 `v*` 标签；
- 运行环境：`windows-latest`；
- 步骤：`npm ci` → `npm run check` → `npm run tauri:build` → 生成 `SHA256SUMS.txt` → `gh release create/upload`；
- 权限：`contents: write`。

发布新版本：

```powershell
npm run version:set -- 0.48.1
# 编辑 CHANGELOG.md，补充版本说明
npm run version:check

git add -A
git commit -m "release: v0.48.1"
git tag -a v0.48.1 -m "Auralis 0.48.1"
git push origin main --tags
```

然后到仓库 **Actions → Release** 查看构建结果。工作流完成后，Release 会自动包含 MSI、NSIS 与 `SHA256SUMS.txt`。

> 工作流只对**推送标签**生效。当前 `v0.48.0` 是手动发布的；后续版本直接使用自动工作流即可。

## 4. Release 正文模板

```markdown
## 下载

- Windows x64（推荐）：[Auralis_0.48.0_x64-setup.exe](...)
- MSI：[Auralis_0.48.0_x64_en-US.msi](...)
- 校验值：[SHA256SUMS.txt](...)

## 变更

见 CHANGELOG 的 0.48.0 段。

## 已知限制

- 安装包未做 Authenticode 签名，SmartScreen 可能提示未知发布者。
- VB-CABLE 安装需要管理员权限并重启 Windows。
- 应用级采集需要 Windows 11 22H2+。
- 音频解码内存上限 512 MB；超长音频未做流式播放。
- 不直接支持向任意进程注入音频，需使用 VB-CABLE。
```

## 5. 发布规则与检查

- tag 使用 `vX.Y.Z`，与 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 一致；
- 发布前运行 `npm run version:check`；
- 不上传 `node_modules/`、`target/`、`artifacts/` 到 Git；
- 同一个版本不要替换已发布的二进制；修复发新的补丁版本；
- 安装包必须同时提供 MSI 与 NSIS 两种；
- 提供 `SHA256SUMS.txt`；
- Release 正文写明下载、变更、已知限制；
- 不删除旧版本，除非确认没有用户依赖；
- 使用 GitHub 自带的 `GITHUB_TOKEN`，不要在仓库里硬编码 PAT；
- 自动工作流的 runner 是 Windows，因此 MSI/NSIS 由 CI 直接构建，无需本地交叉编译。

## 6. 本地核对

发布前建议：

```powershell
npm run check
npm run ui:check
npm run ui:zoom
cd src-tauri
cargo fmt --check
cargo test
cargo clippy --all-targets -- -D warnings
cd ..
npm run tauri:build
npm run install:smoke
npm run release:manifest
```

`release:manifest` 会读取 `artifacts/installers` 中的安装包生成 `release-manifest.json`；安装包被 `.gitignore` 忽略，不会进入提交。
