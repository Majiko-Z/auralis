mod audio;
mod autostart;
mod capture;
pub mod cleanup;
mod commands;
mod diagnostics;
mod guide;
mod occupancy;
mod paths;
mod platform;
mod process_wasapi;
mod state;
mod storage;
mod vb_cable;

use paths::AppPaths;
use state::AppState;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::Manager;

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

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
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = tauri::Manager::get_webview_window(app, "main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(state)
        .setup(|app| {
            let capture_handle = app.handle().clone();
            capture_handle.state::<AppState>().restore_app_captures();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(5));
                capture_handle.state::<AppState>().restore_app_captures();
            });
            let refresh_handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(8));
                refresh_handle.state::<AppState>().refresh_changed_files();
            });
            let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出 Auralis", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            TrayIconBuilder::with_id("main-tray")
                .icon(
                    app.default_window_icon()
                        .ok_or("missing window icon")?
                        .clone(),
                )
                .tooltip("聆境 Auralis")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;
            // The window starts hidden. The frontend shows it after the
            // bootstrap completes; this fallback keeps a normal launch usable
            // even if the webview fails before reaching that effect.
            if !std::env::args().any(|arg| arg == "--minimized") {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(1200));
                    if let Some(window) = handle.get_webview_window("main") {
                        if !window.is_visible().unwrap_or(false) {
                            show_main_window(&handle);
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::set_theme,
            commands::set_autostart,
            commands::set_onboarding_seen,
            commands::set_uninstall_keep_data,
            commands::export_diagnostics,
            commands::open_user_guide,
            commands::user_guide_path,
            commands::install_vb_cable,
            commands::open_vb_cable_page,
            commands::get_soundboard,
            commands::get_library,
            commands::get_sound_cover,
            commands::assign_sound_slot,
            commands::remove_sound,
            commands::create_collection,
            commands::delete_collection,
            commands::set_sound_collection,
            commands::set_sound_tags,
            commands::batch_move_sounds,
            commands::batch_add_tags,
            commands::batch_remove_sounds,
            commands::relocate_sound,
            commands::scan_duplicates,
            commands::resolve_duplicates,
            commands::import_audio_dialog,
            commands::relocate_audio_dialog,
            commands::import_audio,
            commands::play_sound,
            commands::play_slot,
            commands::stop_sound,
            commands::pause_sound,
            commands::resume_sound,
            commands::seek_sound,
            commands::stop_all,
            commands::get_playback_state,
            commands::reconnect_audio,
            commands::get_audio_devices,
            commands::get_audio_sessions,
            commands::set_output_device,
            commands::get_app_captures,
            commands::get_saved_app_captures,
            commands::restore_app_captures,
            commands::start_app_capture,
            commands::stop_app_capture,
            commands::set_app_capture_mute,
            commands::set_app_capture_route,
            commands::stop_all_app_captures,
            commands::get_loopback_status,
            commands::start_loopback,
            commands::stop_loopback,
            commands::get_voice_status,
            commands::configure_voice,
            commands::set_soundboard_voice_send,
            commands::set_system_voice_route,
            commands::set_system_voice_volume,
            commands::set_system_voice_mute,
            commands::set_system_voice_delay,
            commands::set_master_volume,
            commands::clear_slot,
            commands::set_global_hotkeys_enabled,
            commands::set_global_hotkey_bindings,
            commands::set_global_transport_hotkey_bindings
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Auralis");
}
