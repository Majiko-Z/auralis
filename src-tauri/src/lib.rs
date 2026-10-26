mod audio;
pub mod cleanup;
mod commands;
mod paths;
mod platform;
mod state;
mod storage;

use paths::AppPaths;
use state::AppState;

pub fn run() {
    let paths = AppPaths::resolve();
    if let Err(error) = paths.ensure_dirs() {
        eprintln!("Auralis: cannot prepare app directories: {error}");
    }

    // Keep WebView2's profile inside the app-owned tree so uninstall cleanup
    // can remove it without touching other browser installations.
    #[cfg(windows)]
    unsafe {
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &paths.webview2_dir);
    }

    let state = AppState::initialize(paths);

    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::set_theme,
            commands::get_soundboard,
            commands::import_audio_dialog,
            commands::import_audio,
            commands::play_sound,
            commands::play_slot,
            commands::stop_sound,
            commands::stop_all,
            commands::get_playback_state,
            commands::reconnect_audio,
            commands::set_master_volume,
            commands::clear_slot,
            commands::set_global_hotkeys_enabled
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Auralis");
}
