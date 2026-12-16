use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::audio::{
    decode_file, list_audio_devices, supported_extension, AudioDevicesView, AudioInfo,
    PlaybackState,
};
use crate::platform::{CapabilityGate, OsInfo};
use crate::state::{AppState, InstallMeta, VoiceStatus};
use crate::storage::{unix_seconds, CollectionRecord, SoundRecord, TagRecord, SOUNDBOARD_SLOTS};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathsView {
    pub data_root: String,
    pub database: String,
    pub uninstall_meta: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundView {
    pub id: String,
    pub path: String,
    pub title: String,
    pub duration_ms: i64,
    pub sample_rate: u32,
    pub channels: u16,
    pub peaks: Vec<f32>,
    pub missing: bool,
    pub added_at: i64,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub has_cover: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PadView {
    pub slot: i64,
    pub sound: Option<SoundView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySoundView {
    pub sound: SoundView,
    pub assigned_slot: Option<i64>,
    pub collection_id: Option<String>,
    pub tags: Vec<String>,
    pub duplicate_group: Option<String>,
    pub duplicate_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryView {
    pub sounds: Vec<LibrarySoundView>,
    pub collections: Vec<CollectionRecord>,
    pub tags: Vec<TagRecord>,
    pub total: i64,
    pub assigned: i64,
    pub unassigned: i64,
    pub missing: i64,
    pub duplicate_files: i64,
    pub duplicate_groups: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateScanResult {
    pub scanned: i64,
    pub errors: Vec<String>,
    pub library: LibraryView,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundboardView {
    pub slots: Vec<PadView>,
    pub sound_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub board: SoundboardView,
    pub imported: usize,
    pub unassigned: usize,
    pub errors: Vec<String>,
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
    pub audio: AudioInfo,
    pub soundboard: SoundboardView,
    pub master_volume: f32,
    pub global_hotkeys_enabled: bool,
    pub global_hotkeys: Vec<String>,
    pub global_transport_hotkeys: Vec<String>,
    pub onboarding_seen: bool,
    pub uninstall_keep_data: bool,
    pub autostart: bool,
    pub start_minimized: bool,
    pub voice: VoiceStatus,
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> BootstrapPayload {
    let soundboard = board(&state);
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
        audio: state.audio.info(),
        soundboard,
        master_volume: state.audio.state().master_volume,
        global_hotkeys_enabled: state.global_hotkeys_enabled(),
        global_hotkeys: state.global_hotkey_bindings(),
        global_transport_hotkeys: state.global_transport_hotkey_bindings(),
        onboarding_seen: state.onboarding_seen(),
        uninstall_keep_data: state.uninstall_keep_data(),
        autostart: crate::autostart::is_enabled(),
        start_minimized: std::env::args().any(|arg| arg == "--minimized"),
        voice: state.voice_status(),
    }
}

#[tauri::command]
pub fn set_theme(state: State<'_, AppState>, theme: String) -> Result<(), String> {
    state.set_theme(&theme)
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<bool, String> {
    crate::autostart::set_enabled(enabled)?;
    Ok(crate::autostart::is_enabled())
}

#[tauri::command]
pub fn set_onboarding_seen(state: State<'_, AppState>, seen: bool) -> Result<(), String> {
    state.set_onboarding_seen(seen)
}

#[tauri::command]
pub fn export_diagnostics(
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<String, String> {
    crate::diagnostics::export(&state, path)
}

#[tauri::command]
pub fn open_user_guide(app: AppHandle) -> Result<String, String> {
    crate::guide::open(&app)
}

#[tauri::command]
pub fn user_guide_path(app: AppHandle) -> Result<String, String> {
    crate::guide::resolve(&app).map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn install_vb_cable(app: AppHandle) -> Result<String, String> {
    crate::vb_cable::install(&app)
}

#[tauri::command]
pub fn open_vb_cable_page() -> Result<(), String> {
    crate::vb_cable::open_download_page()
}

#[tauri::command]
pub fn set_uninstall_keep_data(state: State<'_, AppState>, keep: bool) -> Result<(), String> {
    state.set_uninstall_keep_data(keep)
}

#[tauri::command]
pub fn get_soundboard(state: State<'_, AppState>) -> SoundboardView {
    board(&state)
}

#[tauri::command]
pub fn relocate_audio_dialog() -> Result<Vec<String>, String> {
    let files = rfd::FileDialog::new()
        .set_title("重新定位音频文件")
        .add_filter(
            "音频 / 视频",
            &[
                "wav", "mp3", "flac", "ogg", "m4a", "aac", "aif", "aiff", "mp4", "m4v", "mov",
                "mkv", "webm",
            ],
        )
        .add_filter("所有文件", &["*"])
        .pick_files()
        .ok_or_else(|| "未选择文件".to_string())?;
    Ok(files
        .into_iter()
        .map(|path| path.to_string_lossy().into_owned())
        .collect())
}

#[tauri::command]
pub fn import_audio_dialog() -> Result<Vec<String>, String> {
    let files = rfd::FileDialog::new()
        .set_title("导入音频到音效板")
        .add_filter(
            "音频 / 视频",
            &[
                "wav", "mp3", "flac", "ogg", "oga", "m4a", "aac", "mp4", "m4v", "mov", "mkv",
                "webm",
            ],
        )
        .pick_files()
        .unwrap_or_default();
    Ok(files
        .into_iter()
        .map(|path| path.to_string_lossy().into_owned())
        .collect())
}

fn file_fingerprint(path: &Path) -> Result<(String, i64), String> {
    let mut file = File::open(path).map_err(|error| format!("无法读取文件：{error}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    let mut size = 0i64;
    loop {
        let read = file
            .read(&mut buffer)
            .map_err(|error| format!("读取文件失败：{error}"))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        size += read as i64;
    }
    let digest = hasher.finalize();
    let mut hash = String::with_capacity(64);
    for byte in digest {
        use std::fmt::Write;
        let _ = write!(&mut hash, "{byte:02x}");
    }
    Ok((hash, size))
}

fn collect_audio_paths(paths: &[String], errors: &mut Vec<String>) -> Vec<String> {
    let mut files = Vec::new();
    for raw in paths {
        let path = PathBuf::from(raw);
        if path.is_dir() {
            collect_dir(&path, &mut files, errors, 0);
        } else if path.is_file() {
            if supported_extension(&path) {
                files.push(path.to_string_lossy().into_owned());
            } else {
                errors.push(format!(
                    "{}：不支持的扩展名",
                    path.file_name()
                        .and_then(|name| name.to_str())
                        .unwrap_or(raw)
                ));
            }
        } else {
            errors.push(format!(
                "{}：文件或目录不存在",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or(raw)
            ));
        }
    }
    files.sort();
    files.dedup();
    files
}

fn collect_dir(dir: &Path, files: &mut Vec<String>, errors: &mut Vec<String>, depth: usize) {
    if depth > 12 || files.len() >= 2000 {
        return;
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) => {
            errors.push(format!("无法读取目录 {}：{error}", dir.display()));
            return;
        }
    };
    for entry in entries.flatten() {
        if files.len() >= 2000 {
            return;
        }
        let path = entry.path();
        if path.is_dir() {
            collect_dir(&path, files, errors, depth + 1);
        } else if supported_extension(&path) {
            files.push(path.to_string_lossy().into_owned());
        }
    }
}

#[tauri::command]
pub async fn import_audio(
    state: State<'_, AppState>,
    paths: Vec<String>,
    assign_slots: Option<bool>,
) -> Result<ImportResult, String> {
    let assign_slots = assign_slots.unwrap_or(true);
    if paths.is_empty() {
        return Ok(ImportResult {
            board: board(&state),
            imported: 0,
            unassigned: 0,
            errors: Vec::new(),
        });
    }

    let mut imported = 0usize;
    let mut unassigned = 0usize;
    let mut errors = Vec::new();
    let mut paths = collect_audio_paths(&paths, &mut errors);
    if paths.is_empty() {
        return Ok(ImportResult {
            board: board(&state),
            imported,
            unassigned,
            errors,
        });
    }
    if paths.len() > 2000 {
        paths.truncate(2000);
        errors.push("一次最多导入 2000 个音频文件，已截断".to_string());
    }

    for raw_path in paths {
        let path = PathBuf::from(&raw_path);
        let display_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or(&raw_path)
            .to_string();
        if !path.is_file() {
            errors.push(format!("{display_name}：文件不存在"));
            continue;
        }
        if !supported_extension(&path) {
            errors.push(format!("{display_name}：不支持的扩展名"));
            continue;
        }
        if let Some(existing) = state
            .find_sound_by_path(&raw_path)
            .map_err(|error| format!("读取媒体库失败：{error}"))?
        {
            // A cleared pad keeps its media record. Re-importing that same file
            // should restore it to an empty slot instead of dead-ending.
            if state
                .slot_for_sound(&existing.id)
                .map_err(|error| format!("读取槽位失败：{error}"))?
                .is_none()
            {
                if let Some(slot) = state
                    .first_empty_slot()
                    .map_err(|error| format!("查找空槽位失败：{error}"))?
                {
                    state
                        .assign_slot(slot, &existing.id)
                        .map_err(|error| format!("恢复槽位失败：{error}"))?;
                    imported += 1;
                    continue;
                }
            }
            errors.push(format!("{display_name}：已经在媒体库中"));
            continue;
        }

        let decode_path = path.clone();
        let decoded =
            match tauri::async_runtime::spawn_blocking(move || decode_file(&decode_path)).await {
                Ok(Ok(decoded)) => decoded,
                Ok(Err(error)) => {
                    errors.push(format!("{display_name}：{error}"));
                    continue;
                }
                Err(error) => {
                    errors.push(format!("{display_name}：解码线程失败（{error}）"));
                    continue;
                }
            };

        let id = Uuid::new_v4().to_string();
        let title = decoded
            .metadata
            .title
            .clone()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| {
                path.file_stem()
                    .and_then(|stem| stem.to_str())
                    .unwrap_or(&display_name)
                    .to_string()
            });
        let record = SoundRecord {
            id: id.clone(),
            path: raw_path.clone(),
            title,
            duration_ms: decoded.duration_ms,
            sample_rate: decoded.sound.sample_rate,
            channels: decoded.sound.channels,
            peaks: decoded.peaks,
            added_at: unix_seconds(),
            collection_id: None,
            artist: decoded.metadata.artist.clone(),
            album: decoded.metadata.album.clone(),
            has_cover: false,
        };
        if let Err(error) = state.add_sound(&record) {
            errors.push(format!("{display_name}：写入媒体库失败（{error}）"));
            continue;
        }
        if let (Some(mime), Some(data)) = (
            decoded.metadata.cover_mime.as_deref(),
            decoded.metadata.cover_data.as_deref(),
        ) {
            if let Err(error) = state.set_sound_cover(&id, mime, data) {
                errors.push(format!("{display_name}：写入封面失败（{error}）"));
            }
        }
        state.remember_file_state(&id, Path::new(&raw_path));
        if let Ok((hash, size)) = file_fingerprint(Path::new(&raw_path)) {
            if let Err(error) = state.set_fingerprint(&id, &hash, size) {
                errors.push(format!("{display_name}：写入内容指纹失败（{error}）"));
            }
        }
        // Short effects are prewarmed for low-latency triggering. Long files
        // wait until first play so importing a folder cannot balloon memory.
        if decoded.duration_ms <= 60_000 {
            state.cache_sound(&id, decoded.sound);
        }

        imported += 1;
        if assign_slots {
            match state.first_empty_slot() {
                Ok(Some(slot)) => {
                    if let Err(error) = state.assign_slot(slot, &id) {
                        errors.push(format!("{display_name}：绑定槽位失败（{error}）"));
                    }
                }
                Ok(None) => {
                    unassigned += 1;
                }
                Err(error) => {
                    unassigned += 1;
                    errors.push(format!("{display_name}：查找空槽位失败（{error}）"));
                }
            }
        } else {
            unassigned += 1;
        }
    }

    Ok(ImportResult {
        board: board(&state),
        imported,
        unassigned,
        errors,
    })
}

#[tauri::command]
pub async fn play_sound(state: State<'_, AppState>, id: String) -> Result<PlaybackState, String> {
    let record = state
        .find_sound(&id)?
        .ok_or_else(|| "音效不在媒体库中".to_string())?;
    play_record(&state, record, true).await
}

#[tauri::command]
pub async fn play_slot(state: State<'_, AppState>, slot: i64) -> Result<PlaybackState, String> {
    let record = state
        .sound_at_slot(slot)?
        .ok_or_else(|| format!("槽位 {} 还没有音效", slot + 1))?;
    let send_voice = state.soundboard_voice_enabled();
    play_record(&state, record, send_voice).await
}

async fn play_record(
    state: &AppState,
    record: SoundRecord,
    send_voice: bool,
) -> Result<PlaybackState, String> {
    if !Path::new(&record.path).is_file() {
        return Err("音频文件已移动或缺失，请重新导入".to_string());
    }
    let path = PathBuf::from(record.path);
    let audio = state.audio.clone();
    let voice = state.voice_engine();
    let volume = state.audio.state().master_volume;
    let voice_volume = state.voice_volume();
    tauri::async_runtime::spawn_blocking(move || {
        let primary = audio.play_sound(&record.id, &path, volume)?;
        if send_voice {
            if let Some(voice) = voice {
                let _ = voice.play_sound(&record.id, &path, voice_volume);
            }
        }
        Ok(primary)
    })
    .await
    .map_err(|error| format!("播放线程失败：{error}"))?
}

#[tauri::command]
pub fn pause_sound(state: State<'_, AppState>, id: String) -> Result<PlaybackState, String> {
    let next = state.audio.pause_sound(&id)?;
    if let Some(voice) = state.voice_engine() {
        let _ = voice.pause_sound(&id);
    }
    Ok(next)
}

#[tauri::command]
pub fn resume_sound(state: State<'_, AppState>, id: String) -> Result<PlaybackState, String> {
    let next = state.audio.resume_sound(&id)?;
    if let Some(voice) = state.voice_engine() {
        let _ = voice.resume_sound(&id);
    }
    Ok(next)
}

#[tauri::command]
pub fn seek_sound(
    state: State<'_, AppState>,
    id: String,
    seconds: f64,
) -> Result<PlaybackState, String> {
    let next = state.audio.seek_sound(&id, seconds)?;
    if let Some(voice) = state.voice_engine() {
        let _ = voice.seek_sound(&id, seconds);
    }
    Ok(next)
}

#[tauri::command]
pub fn stop_sound(state: State<'_, AppState>, id: String) -> Result<PlaybackState, String> {
    state.audio.stop_sound(&id)?;
    if let Some(voice) = state.voice_engine() {
        let _ = voice.stop_sound(&id);
    }
    Ok(state.audio.state())
}

#[tauri::command]
pub fn stop_all(state: State<'_, AppState>) -> Result<PlaybackState, String> {
    state.audio.stop_all()?;
    if let Some(voice) = state.voice_engine() {
        let _ = voice.stop_all();
    }
    Ok(state.audio.state())
}

#[tauri::command]
pub fn get_playback_state(state: State<'_, AppState>) -> PlaybackState {
    state.audio.state()
}

#[tauri::command]
pub fn set_master_volume(state: State<'_, AppState>, volume: f32) -> Result<PlaybackState, String> {
    state.set_master_volume(volume)?;
    Ok(state.audio.state())
}

#[tauri::command]
pub fn get_saved_app_captures(state: State<'_, AppState>) -> Vec<crate::storage::AppCaptureConfig> {
    state.saved_app_captures()
}

#[tauri::command]
pub fn restore_app_captures(
    state: State<'_, AppState>,
) -> Vec<crate::process_wasapi::AppCaptureStatus> {
    state.restore_app_captures();
    state.app_capture_statuses()
}

#[tauri::command]
pub fn get_app_captures(
    state: State<'_, AppState>,
) -> Vec<crate::process_wasapi::AppCaptureStatus> {
    state.app_capture_statuses()
}

#[tauri::command]
pub fn start_app_capture(
    state: State<'_, AppState>,
    pid: u32,
    gain: f32,
    delay_ms: f32,
    route: String,
) -> Result<Vec<crate::process_wasapi::AppCaptureStatus>, String> {
    state.start_app_capture(pid, gain, delay_ms, &route)
}

#[tauri::command]
pub fn set_app_capture_route(
    state: State<'_, AppState>,
    pid: u32,
    route: String,
) -> Vec<crate::process_wasapi::AppCaptureStatus> {
    state.set_app_capture_route(pid, &route)
}

#[tauri::command]
pub fn set_app_capture_mute(
    state: State<'_, AppState>,
    pid: u32,
    muted: bool,
) -> Vec<crate::process_wasapi::AppCaptureStatus> {
    state.set_app_capture_mute(pid, muted)
}

#[tauri::command]
pub fn stop_app_capture(
    state: State<'_, AppState>,
    pid: u32,
) -> Vec<crate::process_wasapi::AppCaptureStatus> {
    state.stop_app_capture(pid)
}

#[tauri::command]
pub fn stop_all_app_captures(
    state: State<'_, AppState>,
) -> Vec<crate::process_wasapi::AppCaptureStatus> {
    state.stop_all_app_captures()
}

#[tauri::command]
pub fn get_loopback_status(state: State<'_, AppState>) -> crate::capture::LoopbackStatus {
    state.loopback_status()
}

#[tauri::command]
pub fn start_loopback(
    state: State<'_, AppState>,
) -> Result<crate::capture::LoopbackStatus, String> {
    state.start_loopback()
}

#[tauri::command]
pub fn stop_loopback(state: State<'_, AppState>) -> crate::capture::LoopbackStatus {
    state.stop_loopback()
}

#[tauri::command]
pub fn get_voice_status(state: State<'_, AppState>) -> VoiceStatus {
    state.voice_status()
}

#[tauri::command]
pub fn set_system_voice_delay(
    state: State<'_, AppState>,
    delay_ms: f32,
) -> Result<VoiceStatus, String> {
    state.set_system_voice_delay(delay_ms)
}

#[tauri::command]
pub fn set_system_voice_mute(
    state: State<'_, AppState>,
    muted: bool,
) -> Result<VoiceStatus, String> {
    state.set_system_voice_mute(muted)
}

#[tauri::command]
pub fn set_system_voice_volume(
    state: State<'_, AppState>,
    volume: f32,
) -> Result<VoiceStatus, String> {
    state.set_system_voice_volume(volume)
}

#[tauri::command]
pub fn set_system_voice_route(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<VoiceStatus, String> {
    state.set_system_voice_route(enabled)
}

#[tauri::command]
pub fn set_soundboard_voice_send(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<VoiceStatus, String> {
    state.set_soundboard_voice_enabled(enabled)
}

#[tauri::command]
pub fn configure_voice(
    state: State<'_, AppState>,
    enabled: bool,
    device: Option<String>,
    volume: f32,
    delay_ms: Option<f32>,
) -> Result<VoiceStatus, String> {
    let delay_ms = delay_ms.unwrap_or_else(|| state.voice_status().delay_ms);
    state.set_voice_config(enabled, device.as_deref(), volume, delay_ms)
}

#[tauri::command]
pub async fn get_audio_sessions() -> Result<Vec<crate::occupancy::AudioSessionInfo>, String> {
    tauri::async_runtime::spawn_blocking(crate::occupancy::audio_sessions)
        .await
        .map_err(|error| format!("设备占用线程失败：{error}"))?
}

#[tauri::command]
pub fn get_audio_devices() -> AudioDevicesView {
    list_audio_devices()
}

#[tauri::command]
pub fn set_output_device(
    state: State<'_, AppState>,
    name: Option<String>,
) -> Result<AudioInfo, String> {
    state.set_output_device(name.as_deref())?;
    state.audio.set_output_device(name)?;
    Ok(state.audio.info())
}

#[tauri::command]
pub fn reconnect_audio(state: State<'_, AppState>) -> Result<AudioInfo, String> {
    state.audio.reconnect()?;
    Ok(state.audio.info())
}

#[tauri::command]
pub fn set_global_transport_hotkey_bindings(
    state: State<'_, AppState>,
    bindings: Vec<String>,
) -> Result<Vec<String>, String> {
    state.set_global_transport_hotkey_bindings(&bindings)
}

#[tauri::command]
pub fn set_global_hotkey_bindings(
    state: State<'_, AppState>,
    bindings: Vec<String>,
) -> Result<Vec<String>, String> {
    state.set_global_hotkey_bindings(&bindings)
}

#[tauri::command]
pub fn set_global_hotkeys_enabled(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    state.set_global_hotkeys_enabled(enabled)?;
    Ok(enabled)
}

#[tauri::command]
pub fn get_library(
    state: State<'_, AppState>,
    query: Option<String>,
    filter: Option<String>,
    collection_id: Option<String>,
    tag: Option<String>,
    sort: Option<String>,
) -> LibraryView {
    library(
        &state,
        query.as_deref(),
        filter.as_deref(),
        collection_id.as_deref(),
        tag.as_deref(),
        sort.as_deref(),
    )
}

#[tauri::command]
pub fn get_sound_cover(state: State<'_, AppState>, id: String) -> Result<Option<String>, String> {
    use base64::Engine as _;
    let Some((mime, data)) = state.sound_cover(&id)? else {
        return Ok(None);
    };
    let encoded = base64::engine::general_purpose::STANDARD.encode(data);
    Ok(Some(format!("data:{mime};base64,{encoded}")))
}

#[tauri::command]
pub fn assign_sound_slot(
    state: State<'_, AppState>,
    sound_id: String,
    slot: i64,
) -> Result<LibraryView, String> {
    if state.find_sound(&sound_id)?.is_none() {
        return Err("音效不在媒体库中".to_string());
    }
    state.assign_sound_to_slot(slot, &sound_id)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn remove_sound(state: State<'_, AppState>, id: String) -> Result<LibraryView, String> {
    state.remove_sound(&id)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn create_collection(state: State<'_, AppState>, name: String) -> Result<LibraryView, String> {
    state.create_collection(&name)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn delete_collection(state: State<'_, AppState>, id: String) -> Result<LibraryView, String> {
    state.delete_collection(&id)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn set_sound_collection(
    state: State<'_, AppState>,
    sound_id: String,
    collection_id: Option<String>,
) -> Result<LibraryView, String> {
    if state.find_sound(&sound_id)?.is_none() {
        return Err("音效不在媒体库中".to_string());
    }
    state.set_sound_collection(&sound_id, collection_id.as_deref())?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn set_sound_tags(
    state: State<'_, AppState>,
    sound_id: String,
    tags: Vec<String>,
) -> Result<LibraryView, String> {
    if state.find_sound(&sound_id)?.is_none() {
        return Err("音效不在媒体库中".to_string());
    }
    state.set_sound_tags(&sound_id, &tags)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn batch_move_sounds(
    state: State<'_, AppState>,
    sound_ids: Vec<String>,
    collection_id: Option<String>,
) -> Result<LibraryView, String> {
    state.move_sounds_to_collection(&sound_ids, collection_id.as_deref())?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn batch_add_tags(
    state: State<'_, AppState>,
    sound_ids: Vec<String>,
    tags: Vec<String>,
) -> Result<LibraryView, String> {
    state.add_tags_to_sounds(&sound_ids, &tags)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn batch_remove_sounds(
    state: State<'_, AppState>,
    sound_ids: Vec<String>,
) -> Result<LibraryView, String> {
    state.remove_sounds(&sound_ids)?;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub async fn relocate_sound(
    state: State<'_, AppState>,
    id: String,
    path: String,
) -> Result<LibraryView, String> {
    let record = state
        .find_sound(&id)?
        .ok_or_else(|| "音效不在媒体库中".to_string())?;
    if !Path::new(&path).is_file() {
        return Err("选择的文件不存在".to_string());
    }
    let source = PathBuf::from(&path);
    let decoded = tauri::async_runtime::spawn_blocking(move || decode_file(&source))
        .await
        .map_err(|error| format!("解码线程失败：{error}"))?
        .map_err(|error| error.to_string())?;
    state.update_sound_file(
        &id,
        &path,
        decoded.duration_ms,
        decoded.sound.sample_rate,
        decoded.sound.channels,
        &decoded.peaks,
    )?;
    state.forget_audio_cache(&id);
    let _ = record;
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub async fn scan_duplicates(state: State<'_, AppState>) -> Result<DuplicateScanResult, String> {
    let sounds = state.all_sounds()?;
    let existing = state.fingerprints();
    let mut scanned = 0i64;
    let mut errors = Vec::new();
    for sound in &sounds {
        if existing.contains_key(&sound.id) {
            continue;
        }
        match file_fingerprint(Path::new(&sound.path)) {
            Ok((hash, size)) => {
                if let Err(error) = state.set_fingerprint(&sound.id, &hash, size) {
                    errors.push(format!("{}：{error}", sound.title));
                } else {
                    scanned += 1;
                }
            }
            Err(error) => errors.push(format!("{}：{error}", sound.title)),
        }
    }
    Ok(DuplicateScanResult {
        scanned,
        errors,
        library: library(&state, None, None, None, None, None),
    })
}

#[tauri::command]
pub fn resolve_duplicates(
    state: State<'_, AppState>,
    keep_id: String,
) -> Result<LibraryView, String> {
    let fingerprints = state.fingerprints();
    let keep = fingerprints
        .get(&keep_id)
        .ok_or_else(|| "该素材还没有内容指纹，请先扫描重复项".to_string())?;
    let remove: Vec<String> = fingerprints
        .values()
        .filter(|fingerprint| fingerprint.hash == keep.hash)
        .map(|fingerprint| fingerprint.sound_id.clone())
        .filter(|id| id != &keep_id)
        .collect();
    if !remove.is_empty() {
        state.remove_sounds(&remove)?;
    }
    Ok(library(&state, None, None, None, None, None))
}

#[tauri::command]
pub fn clear_slot(state: State<'_, AppState>, slot: i64) -> Result<SoundboardView, String> {
    state.clear_slot(slot)?;
    Ok(board(&state))
}

fn board(state: &AppState) -> SoundboardView {
    let slots = state.soundboard_slots().unwrap_or_else(|_| {
        (0..SOUNDBOARD_SLOTS)
            .map(|slot| crate::storage::SlotRecord { slot, sound: None })
            .collect()
    });
    SoundboardView {
        slots: slots
            .into_iter()
            .map(|slot| PadView {
                slot: slot.slot,
                sound: slot.sound.map(|sound| sound_view(&sound)),
            })
            .collect(),
        sound_count: state.sound_count(),
    }
}

fn sound_view(sound: &SoundRecord) -> SoundView {
    SoundView {
        id: sound.id.clone(),
        path: sound.path.clone(),
        title: sound.title.clone(),
        duration_ms: sound.duration_ms,
        sample_rate: sound.sample_rate,
        channels: sound.channels,
        peaks: sound.peaks.clone(),
        missing: !Path::new(&sound.path).is_file(),
        added_at: sound.added_at,
        artist: sound.artist.clone(),
        album: sound.album.clone(),
        has_cover: sound.has_cover,
    }
}

fn library(
    state: &AppState,
    query: Option<&str>,
    filter: Option<&str>,
    collection_filter: Option<&str>,
    tag_filter: Option<&str>,
    sort: Option<&str>,
) -> LibraryView {
    let sounds = state.all_sounds().unwrap_or_default();
    let slots = state.soundboard_slots().unwrap_or_default();
    let assigned: HashMap<String, i64> = slots
        .into_iter()
        .filter_map(|slot| slot.sound.map(|sound| (sound.id, slot.slot)))
        .collect();
    let collections = state.collections().unwrap_or_default();
    let tags = state.tags().unwrap_or_default();
    let tags_by_sound = state.tags_by_sound();
    let fingerprints = state.fingerprints();
    let mut hash_counts: HashMap<String, i64> = HashMap::new();
    for fingerprint in fingerprints.values() {
        *hash_counts.entry(fingerprint.hash.clone()).or_insert(0) += 1;
    }
    let duplicate_groups = hash_counts.values().filter(|count| **count > 1).count() as i64;
    let duplicate_files: i64 = hash_counts
        .values()
        .filter(|count| **count > 1)
        .copied()
        .sum();
    let normalized_query = query.unwrap_or_default().trim().to_lowercase();
    let normalized_filter = filter.unwrap_or("all");
    let normalized_collection = collection_filter.unwrap_or("all");
    let normalized_tag = tag_filter.unwrap_or("all");
    let fts_ids = if normalized_query.chars().count() >= 3 {
        state.search_sounds(&normalized_query).map(|matches| {
            matches
                .into_iter()
                .map(|sound| sound.id)
                .collect::<std::collections::HashSet<_>>()
        })
    } else {
        None
    };
    let mut total = 0i64;
    let mut assigned_count = 0i64;
    let mut unassigned_count = 0i64;
    let mut missing_count = 0i64;
    let mut views = Vec::new();

    for sound in sounds {
        let view = sound_view(&sound);
        let sound_tags = tags_by_sound.get(&sound.id).cloned().unwrap_or_default();
        total += 1;
        if view.missing {
            missing_count += 1;
        }
        let slot = assigned.get(&sound.id).copied();
        if slot.is_some() {
            assigned_count += 1;
        } else {
            unassigned_count += 1;
        }
        let duplicate_group = fingerprints.get(&sound.id).and_then(|fingerprint| {
            (hash_counts.get(&fingerprint.hash).copied().unwrap_or(0) > 1)
                .then(|| fingerprint.hash.clone())
        });
        let duplicate_count = duplicate_group
            .as_ref()
            .and_then(|hash| hash_counts.get(hash).copied())
            .unwrap_or(1);
        let matches_filter = match normalized_filter {
            "assigned" => slot.is_some(),
            "unassigned" => slot.is_none(),
            "missing" => view.missing,
            "duplicates" => duplicate_group.is_some(),
            _ => true,
        };
        let matches_collection = match normalized_collection {
            "all" => true,
            "unfiled" => sound.collection_id.is_none(),
            id => sound.collection_id.as_deref() == Some(id),
        };
        let matches_tag =
            normalized_tag == "all" || sound_tags.iter().any(|tag| tag == normalized_tag);
        let matches_query = normalized_query.is_empty()
            || fts_ids
                .as_ref()
                .map(|ids| ids.contains(&sound.id))
                .unwrap_or_else(|| {
                    view.title.to_lowercase().contains(&normalized_query)
                        || view.path.to_lowercase().contains(&normalized_query)
                        || view
                            .artist
                            .as_deref()
                            .map(|value| value.to_lowercase().contains(&normalized_query))
                            .unwrap_or(false)
                        || view
                            .album
                            .as_deref()
                            .map(|value| value.to_lowercase().contains(&normalized_query))
                            .unwrap_or(false)
                });
        if matches_filter && matches_collection && matches_tag && matches_query {
            views.push(LibrarySoundView {
                sound: view,
                assigned_slot: slot,
                collection_id: sound.collection_id,
                tags: sound_tags,
                duplicate_group,
                duplicate_count,
            });
        }
    }

    match sort.unwrap_or("recent") {
        "title" => views.sort_by(|a, b| {
            a.sound
                .title
                .to_lowercase()
                .cmp(&b.sound.title.to_lowercase())
        }),
        "duration" => views.sort_by_key(|item| item.sound.duration_ms),
        _ => views.sort_by_key(|a| std::cmp::Reverse(a.sound.added_at)),
    }

    LibraryView {
        sounds: views,
        collections,
        tags,
        total,
        assigned: assigned_count,
        unassigned: unassigned_count,
        missing: missing_count,
        duplicate_files,
        duplicate_groups,
    }
}
