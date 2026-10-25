use serde::Serialize;
use tauri::State;

use crate::platform::{CapabilityGate, OsInfo};
use crate::state::{AppState, InstallMeta};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathsView {
    pub data_root: String,
    pub database: String,
    pub uninstall_meta: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapPayload {
    pub runtime: &'static str,
    pub app_version: String,
    pub build_profile: &'static str,
    pub os: OsInfo,
    pub capabilities: Vec<CapabilityGate>,
    pub theme: String,
    pub paths: PathsView,
    pub install_meta: InstallMeta,
    pub schema_version: Option<i64>,
    pub storage_ready: bool,
    pub storage_error: Option<String>,
    pub warnings: Vec<String>,
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> BootstrapPayload {
    BootstrapPayload {
        runtime: "desktop",
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        build_profile: if cfg!(debug_assertions) {
            "debug"
        } else {
            "release"
        },
        os: state.os.clone(),
        capabilities: state.capabilities.clone(),
        theme: state.theme(),
        paths: PathsView {
            data_root: state.paths.display_root(),
            database: state.paths.display_db(),
            uninstall_meta: state.paths.display_uninstall_meta(),
        },
        install_meta: state.install_meta.clone(),
        schema_version: state.schema_version(),
        storage_ready: state.storage_error.is_none(),
        storage_error: state.storage_error.clone(),
        warnings: state.warnings.clone(),
    }
}

#[tauri::command]
pub fn set_theme(state: State<'_, AppState>, theme: String) -> Result<(), String> {
    state.set_theme(&theme)
}
