use std::path::Path;

use serde_json::json;

use crate::state::AppState;
use crate::storage::unix_seconds;

const LOG_TAIL_BYTES: u64 = 32 * 1024;

pub fn export(state: &AppState, target: Option<String>) -> Result<String, String> {
    let payload = build_payload(state);
    let bytes = serde_json::to_vec_pretty(&payload)
        .map_err(|error| format!("诊断包序列化失败：{error}"))?;
    let path = match target {
        Some(path) if !path.trim().is_empty() => std::path::PathBuf::from(path),
        _ => {
            let name = format!("Auralis-diagnostics-{}.json", unix_seconds());
            rfd::FileDialog::new()
                .set_file_name(name)
                .add_filter("JSON", &["json"])
                .save_file()
                .ok_or_else(|| "已取消导出诊断包".to_string())?
        }
    };
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| format!("无法创建诊断包目录：{error}"))?;
    }
    std::fs::write(&path, bytes).map_err(|error| format!("无法写入诊断包：{error}"))?;
    Ok(path.to_string_lossy().into_owned())
}

fn build_payload(state: &AppState) -> serde_json::Value {
    let audio = state.audio.info();
    let voice = state.voice_status();
    let logs = read_log_tails(&state.paths.log_dir);
    json!({
        "diagnosticsSchemaVersion": 1,
        "product": "Auralis",
        "generatedAtUnix": unix_seconds(),
        "appVersion": env!("CARGO_PKG_VERSION"),
        "buildProfile": if cfg!(debug_assertions) { "debug" } else { "release" },
        "os": state.os,
        "capabilities": state.capabilities,
        "paths": {
            "dataRoot": state.paths.display_root(),
            "database": state.paths.display_db(),
            "uninstallMeta": state.paths.display_uninstall_meta(),
        },
        "installMeta": state.install_meta,
        "schemaVersion": state.schema_version(),
        "storageReady": state.storage_error.is_none(),
        "storageError": state.storage_error,
        "warnings": state.warnings,
        "audio": audio,
        "voice": voice,
        "logs": logs,
        "notes": [
            "不含音频内容、原始媒体文件或系统凭据。",
            "日志仅包含最近 32 KB 的尾部。"
        ]
    })
}

fn read_log_tails(dir: &Path) -> Vec<serde_json::Value> {
    let mut entries = Vec::new();
    let Ok(read_dir) = std::fs::read_dir(dir) else {
        return entries;
    };
    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let size = metadata.len();
        let tail = std::fs::read(&path)
            .map(|bytes| {
                let start = bytes.len().saturating_sub(LOG_TAIL_BYTES as usize);
                String::from_utf8_lossy(&bytes[start..]).into_owned()
            })
            .unwrap_or_else(|error| format!("<读取失败：{error}>"));
        entries.push(json!({
            "name": path.file_name().and_then(|name| name.to_str()).unwrap_or("log"),
            "bytes": size,
            "tail": tail,
        }));
    }
    entries.sort_by(|left, right| {
        left.get("name")
            .and_then(|value| value.as_str())
            .cmp(&right.get("name").and_then(|value| value.as_str()))
    });
    entries
}
