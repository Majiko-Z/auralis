use std::path::{Path, PathBuf};

use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};
use windows::core::PCWSTR;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const FILE_NAME: &str = "Auralis-beginner-guide-zh-CN.pdf";
const EMBEDDED: &[u8] = include_bytes!("../resources/Auralis-beginner-guide-zh-CN.pdf");

pub fn resolve(app: &AppHandle) -> Result<PathBuf, String> {
    for candidate in [FILE_NAME.to_string(), format!("resources/{FILE_NAME}")] {
        if let Ok(path) = app.path().resolve(&candidate, BaseDirectory::Resource) {
            if path.is_file() {
                return Ok(path);
            }
        }
    }

    // Fallback for installers that do not copy resources: extract the embedded
    // copy into app-local data and open that.
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|error| format!("无法定位应用数据目录：{error}"))?;
    let guide_dir = base.join("guide");
    std::fs::create_dir_all(&guide_dir).map_err(|error| format!("无法创建指南目录：{error}"))?;
    let path = guide_dir.join(FILE_NAME);
    let needs_write = std::fs::metadata(&path)
        .map(|metadata| metadata.len() != EMBEDDED.len() as u64)
        .unwrap_or(true);
    if needs_write {
        std::fs::write(&path, EMBEDDED).map_err(|error| format!("无法释放内置指南：{error}"))?;
    }
    Ok(path)
}

pub fn open(app: &AppHandle) -> Result<String, String> {
    let path = resolve(app)?;
    open_path(&path)?;
    Ok(path.to_string_lossy().into_owned())
}

fn open_path(path: &Path) -> Result<(), String> {
    let operation = wide("open");
    let file = wide(&path.to_string_lossy());
    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(operation.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if result.0 as isize <= 32 {
        return Err("系统没有可打开 PDF 的默认程序".to_string());
    }
    Ok(())
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}
