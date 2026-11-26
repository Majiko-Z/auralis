use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::{AppHandle, Manager};
use windows::core::PCWSTR;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const PACKAGE: &[u8] = include_bytes!("../resources/VBCABLE_Driver_Pack46.zip");
const ZIP_NAME: &str = "VBCABLE_Driver_Pack46.zip";
const SETUP_NAME: &str = "VBCABLE_Setup_x64.exe";
const DOWNLOAD_PAGE: &str = "https://vb-audio.com/Cable/index.htm";

pub fn install(app: &AppHandle) -> Result<String, String> {
    let base = work_dir(app)?;
    let setup = extract_to(&base)?;
    shell_execute("runas", &setup)?;
    Ok("已启动 VB-CABLE 安装程序。完成安装后请重启 Windows，再回到设置页重新检测。".to_string())
}

fn extract_to(base: &Path) -> Result<PathBuf, String> {
    let zip_path = base.join(ZIP_NAME);
    let needs_write = std::fs::metadata(&zip_path)
        .map(|metadata| metadata.len() != PACKAGE.len() as u64)
        .unwrap_or(true);
    if needs_write {
        std::fs::write(&zip_path, PACKAGE)
            .map_err(|error| format!("无法释放 VB-CABLE 安装包：{error}"))?;
    }

    let status = Command::new("tar")
        .args([
            "-xf",
            &zip_path.to_string_lossy(),
            "-C",
            &base.to_string_lossy(),
        ])
        .creation_flags(0x0800_0000)
        .status()
        .map_err(|error| format!("无法解压 VB-CABLE：{error}"))?;
    if !status.success() {
        return Err("VB-CABLE 安装包解压失败".to_string());
    }

    let setup = base.join(SETUP_NAME);
    if !setup.is_file() {
        return Err("VB-CABLE 安装程序缺失".to_string());
    }
    Ok(setup)
}

pub fn open_download_page() -> Result<(), String> {
    shell_execute("open", Path::new(DOWNLOAD_PAGE))
}

fn work_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|error| format!("无法定位应用数据目录：{error}"))?
        .join("vb-cable");
    std::fs::create_dir_all(&base).map_err(|error| format!("无法创建 VB-CABLE 目录：{error}"))?;
    Ok(base)
}

fn shell_execute(operation: &str, target: &Path) -> Result<(), String> {
    let operation = wide(operation);
    let target = wide(&target.to_string_lossy());
    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(operation.as_ptr()),
            PCWSTR(target.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if result.0 as isize <= 32 {
        return Err("操作被取消，或系统无法启动安装程序".to_string());
    }
    Ok(())
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_package_is_official_zip() {
        assert!(PACKAGE.len() > 1_300_000);
        assert_eq!(&PACKAGE[..2], b"PK");
    }

    #[test]
    fn embedded_package_extracts_setup() {
        let base = std::env::temp_dir().join(format!("auralis-vbcable-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        let setup = extract_to(&base).unwrap();
        assert!(setup.is_file());
        assert!(setup.file_name().unwrap() == SETUP_NAME);
        let _ = std::fs::remove_dir_all(&base);
    }
}
