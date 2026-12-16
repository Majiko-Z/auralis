use std::io::Write;
use std::path::Path;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::audio::{decode_file, AudioEngine, AudioInfo};
use crate::capture::{LoopbackCapture, LoopbackStatus};
use crate::paths::AppPaths;
use crate::platform::{self, CapabilityGate, OsInfo};
use crate::process_wasapi::{AppCaptureStatus, ProcessCapture};
use crate::storage::{
    is_valid_theme, unix_seconds, AppCaptureConfig, CollectionRecord, SettingsStore, SlotRecord,
    SoundRecord, StorageError, TagRecord,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct InstallMeta {
    pub schema_version: u32,
    pub install_id: String,
    pub first_installed_at_unix: i64,
    pub last_started_at_unix: i64,
    pub last_version: String,
}

impl Default for InstallMeta {
    fn default() -> Self {
        let now = unix_seconds();
        Self {
            schema_version: 1,
            install_id: Uuid::new_v4().to_string(),
            first_installed_at_unix: now,
            last_started_at_unix: now,
            last_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceStatus {
    pub enabled: bool,
    pub volume: f32,
    pub device: Option<String>,
    pub delay_ms: f32,
    pub soundboard_send: bool,
    pub system_route: bool,
    pub system_volume: f32,
    pub system_muted: bool,
    pub system_delay_ms: f32,
    pub audio: AudioInfo,
}

pub struct AppState {
    pub paths: AppPaths,
    pub os: OsInfo,
    pub capabilities: Vec<CapabilityGate>,
    pub install_meta: InstallMeta,
    pub audio: AudioEngine,
    pub voice: Mutex<Option<AudioEngine>>,
    pub capture: Mutex<Option<LoopbackCapture>>,
    pub app_captures: Mutex<Vec<ProcessCapture>>,
    pub storage: Mutex<Option<SettingsStore>>,
    pub storage_error: Option<String>,
    pub warnings: Vec<String>,
}

impl AppState {
    pub fn initialize(paths: AppPaths) -> Self {
        let mut warnings = Vec::new();
        if let Err(error) = paths.ensure_dirs() {
            warnings.push(format!("无法创建应用数据目录：{error}"));
        }

        let mut install_meta = load_install_meta(&paths.install_meta, &mut warnings);
        install_meta.last_started_at_unix = unix_seconds();
        install_meta.last_version = env!("CARGO_PKG_VERSION").to_string();
        if let Err(error) = write_install_meta(&paths.install_meta, &install_meta) {
            warnings.push(format!("无法写入安装元信息：{error}"));
        }

        // A previous uninstall marker is stale once the app starts again.
        if paths.uninstall_meta.exists() {
            if let Err(error) = std::fs::remove_file(&paths.uninstall_meta) {
                warnings.push(format!("无法清理旧的卸载元信息：{error}"));
            }
        }

        let (storage, storage_error) = match SettingsStore::open(&paths.db_path) {
            Ok(store) => (Some(store), None),
            Err(error) => {
                let message = storage_error_message(&error);
                warnings.push(message.clone());
                (None, Some(message))
            }
        };

        let master_volume = storage
            .as_ref()
            .and_then(|store| store.master_volume().ok())
            .unwrap_or(1.0);
        let output_device = storage
            .as_ref()
            .and_then(|store| store.output_device().ok())
            .flatten();
        let audio = AudioEngine::start(master_volume, output_device);
        if !audio.available() {
            if let Some(error) = audio.info().error {
                warnings.push(format!("音频输出不可用：{error}"));
            }
        }

        let voice_enabled = storage
            .as_ref()
            .and_then(|store| store.voice_enabled().ok())
            .unwrap_or(false);
        let voice_device = storage
            .as_ref()
            .and_then(|store| store.voice_device().ok())
            .flatten();
        let voice_volume = storage
            .as_ref()
            .and_then(|store| store.voice_volume().ok())
            .unwrap_or(1.0);
        let voice_delay = storage
            .as_ref()
            .and_then(|store| store.voice_delay_ms().ok())
            .unwrap_or(0.0);
        let system_route = storage
            .as_ref()
            .and_then(|store| store.system_voice_enabled().ok())
            .unwrap_or(false);
        let system_volume = storage
            .as_ref()
            .and_then(|store| store.system_voice_volume().ok())
            .unwrap_or(1.0);
        let system_muted = storage
            .as_ref()
            .and_then(|store| store.system_voice_muted().ok())
            .unwrap_or(false);
        let system_delay = storage
            .as_ref()
            .and_then(|store| store.system_voice_delay_ms().ok())
            .unwrap_or(0.0);
        let voice = if voice_enabled {
            let engine = AudioEngine::start_with_bus(voice_volume, voice_device, 2);
            let _ = engine.set_delay_ms(voice_delay);
            let _ = engine.set_system_route(system_route);
            let _ = engine.set_system_gain(if system_muted { 0.0 } else { system_volume });
            let _ = engine.set_system_delay_ms(system_delay);
            if !engine.available() {
                if let Some(error) = engine.info().error {
                    warnings.push(format!("语音输出不可用：{error}"));
                }
            }
            Some(engine)
        } else {
            None
        };
        let mut capture = None;
        if voice.is_some() && system_route {
            match LoopbackCapture::start() {
                Ok(started) => capture = Some(started),
                Err(error) => warnings.push(format!("系统声音路由需要回环采集：{error}")),
            }
        }

        let os = platform::os_info();
        let capabilities = platform::capabilities(&os);

        Self {
            paths,
            os,
            capabilities,
            install_meta,
            audio,
            voice: Mutex::new(voice),
            capture: Mutex::new(capture),
            app_captures: Mutex::new(Vec::new()),
            storage: Mutex::new(storage),
            storage_error,
            warnings,
        }
    }

    pub fn onboarding_seen(&self) -> bool {
        self.storage
            .lock()
            .ok()
            .and_then(|storage| {
                storage
                    .as_ref()
                    .and_then(|store| store.onboarding_seen().ok())
            })
            .unwrap_or(false)
    }

    pub fn set_onboarding_seen(&self, seen: bool) -> Result<(), String> {
        self.with_store(|store| store.set_onboarding_seen(seen))
    }

    pub fn uninstall_keep_data(&self) -> bool {
        self.storage
            .lock()
            .ok()
            .and_then(|storage| {
                storage
                    .as_ref()
                    .and_then(|store| store.uninstall_keep_data().ok())
            })
            .unwrap_or(false)
    }

    pub fn set_uninstall_keep_data(&self, keep: bool) -> Result<(), String> {
        self.with_store(|store| store.set_uninstall_keep_data(keep))?;
        let payload = serde_json::json!({ "keepData": keep, "schemaVersion": 1 });
        let bytes = serde_json::to_vec_pretty(&payload).map_err(|error| error.to_string())?;
        let temp = self.paths.uninstall_pref.with_extension("json.tmp");
        std::fs::write(&temp, bytes)
            .and_then(|_| std::fs::rename(&temp, &self.paths.uninstall_pref))
            .map_err(|error| format!("写入卸载偏好失败：{error}"))
    }

    pub fn theme(&self) -> String {
        self.storage
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().and_then(|store| store.theme().ok()))
            .unwrap_or_else(|| "system".to_string())
    }

    pub fn schema_version(&self) -> Option<i64> {
        self.storage
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().and_then(|store| store.schema_version().ok()))
    }

    pub fn set_theme(&self, theme: &str) -> Result<(), String> {
        if !is_valid_theme(theme) {
            return Err(format!("不支持的主题：{theme}"));
        }
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .set_theme(theme)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn global_hotkey_bindings(&self) -> Vec<String> {
        self.storage
            .lock()
            .ok()
            .and_then(|guard| {
                guard
                    .as_ref()
                    .and_then(|store| store.global_hotkey_bindings().ok())
            })
            .unwrap_or_default()
    }

    pub fn global_hotkeys_enabled(&self) -> bool {
        self.storage
            .lock()
            .ok()
            .and_then(|guard| {
                guard
                    .as_ref()
                    .and_then(|store| store.global_hotkeys_enabled().ok())
            })
            .unwrap_or(false)
    }

    pub fn set_global_hotkey_bindings(&self, bindings: &[String]) -> Result<Vec<String>, String> {
        self.with_store(|store| store.set_global_hotkey_bindings(bindings))
    }

    pub fn global_transport_hotkey_bindings(&self) -> Vec<String> {
        self.storage
            .lock()
            .ok()
            .and_then(|guard| {
                guard
                    .as_ref()
                    .and_then(|store| store.global_transport_hotkey_bindings().ok())
            })
            .unwrap_or_default()
    }

    pub fn set_global_transport_hotkey_bindings(
        &self,
        bindings: &[String],
    ) -> Result<Vec<String>, String> {
        self.with_store(|store| store.set_global_transport_hotkey_bindings(bindings))
    }

    pub fn set_output_device(&self, name: Option<&str>) -> Result<(), String> {
        self.with_store(|store| store.set_output_device(name))
    }

    pub fn set_global_hotkeys_enabled(&self, enabled: bool) -> Result<(), String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .set_global_hotkeys_enabled(enabled)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn all_sounds(&self) -> Result<Vec<SoundRecord>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .all_sounds()
            .map_err(|error| storage_error_message(&error))
    }

    pub fn assign_sound_to_slot(&self, slot: i64, sound_id: &str) -> Result<(), String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .assign_sound_to_slot(slot, sound_id)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn move_sounds_to_collection(
        &self,
        ids: &[String],
        collection_id: Option<&str>,
    ) -> Result<(), String> {
        self.with_store(|store| store.move_sounds_to_collection(ids, collection_id))
    }

    pub fn remove_sounds(&self, ids: &[String]) -> Result<(), String> {
        self.with_store(|store| store.remove_sounds(ids))?;
        for id in ids {
            self.audio.remove_sound(id);
        }
        Ok(())
    }

    pub fn add_tags_to_sounds(&self, ids: &[String], tags: &[String]) -> Result<(), String> {
        for id in ids {
            let mut merged = self.sound_tags(id);
            for tag in tags {
                if !merged
                    .iter()
                    .any(|existing| existing.eq_ignore_ascii_case(tag))
                {
                    merged.push(tag.clone());
                }
            }
            self.set_sound_tags(id, &merged)?;
        }
        Ok(())
    }

    pub fn forget_audio_cache(&self, id: &str) {
        self.audio.remove_sound(id);
        if let Some(voice) = self.voice_engine() {
            voice.remove_sound(id);
        }
    }

    pub fn remove_sound(&self, id: &str) -> Result<(), String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .remove_sound(id)
            .map_err(|error| storage_error_message(&error))?;
        self.audio.remove_sound(id);
        if let Some(voice) = self.voice_engine() {
            voice.remove_sound(id);
        }
        Ok(())
    }

    pub fn update_sound_file(
        &self,
        id: &str,
        path: &str,
        duration_ms: i64,
        sample_rate: u32,
        channels: u16,
        peaks: &[f32],
    ) -> Result<(), String> {
        self.with_store(|store| {
            store.update_sound_file(id, path, duration_ms, sample_rate, channels, peaks)
        })
    }

    pub fn remember_file_state(&self, sound_id: &str, path: &Path) {
        if let Ok(metadata) = std::fs::metadata(path) {
            let mtime = metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_secs() as i64)
                .unwrap_or(0);
            let _ = self
                .with_store(|store| store.set_file_state(sound_id, mtime, metadata.len() as i64));
        }
    }

    /// Poll-based watcher for already indexed files. It only re-decodes files
    /// whose mtime/size changed, or files that have not been inspected yet.
    pub fn refresh_changed_files(&self) -> usize {
        let sounds = self.all_sounds().unwrap_or_default();
        let mut refreshed = 0;
        for sound in sounds {
            let path = Path::new(&sound.path);
            let Ok(metadata) = std::fs::metadata(path) else {
                continue;
            };
            let mtime = metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_secs() as i64)
                .unwrap_or(0);
            let size = metadata.len() as i64;
            let stored = self
                .with_store(|store| store.file_state(&sound.id))
                .ok()
                .flatten();
            if stored == Some((mtime, size)) {
                continue;
            }
            let decoded = match decode_file(path) {
                Ok(decoded) => decoded,
                Err(_) => {
                    let _ = self.with_store(|store| store.set_file_state(&sound.id, mtime, size));
                    continue;
                }
            };
            let title = decoded
                .metadata
                .title
                .clone()
                .filter(|value| !value.trim().is_empty())
                .unwrap_or_else(|| {
                    path.file_stem()
                        .and_then(|stem| stem.to_str())
                        .unwrap_or(&sound.title)
                        .to_string()
                });
            let cover_mime = decoded.metadata.cover_mime.as_deref();
            let cover_data = decoded.metadata.cover_data.as_deref();
            let updated = self.with_store(|store| {
                store.update_scanned_sound(
                    &sound.id,
                    &title,
                    decoded.duration_ms,
                    decoded.sound.sample_rate,
                    decoded.sound.channels,
                    &decoded.peaks,
                    decoded.metadata.artist.as_deref(),
                    decoded.metadata.album.as_deref(),
                    cover_mime,
                    cover_data,
                )
            });
            if updated.is_ok() {
                let _ = self.with_store(|store| store.set_file_state(&sound.id, mtime, size));
                self.audio.remove_sound(&sound.id);
                refreshed += 1;
            }
        }
        refreshed
    }

    pub fn set_sound_cover(&self, sound_id: &str, mime: &str, data: &[u8]) -> Result<(), String> {
        self.with_store(|store| store.set_sound_cover(sound_id, mime, data))
    }

    pub fn sound_cover(&self, sound_id: &str) -> Result<Option<(String, Vec<u8>)>, String> {
        self.with_store(|store| store.sound_cover(sound_id))
    }

    pub fn set_fingerprint(&self, sound_id: &str, hash: &str, size: i64) -> Result<(), String> {
        self.with_store(|store| store.set_fingerprint(sound_id, hash, size))
    }

    pub fn fingerprints(
        &self,
    ) -> std::collections::HashMap<String, crate::storage::FingerprintRecord> {
        self.with_store(|store| store.fingerprints())
            .unwrap_or_default()
    }

    pub fn collections(&self) -> Result<Vec<CollectionRecord>, String> {
        self.with_store(|store| store.collections())
    }

    pub fn tags(&self) -> Result<Vec<TagRecord>, String> {
        self.with_store(|store| store.tags())
    }

    pub fn tags_by_sound(&self) -> std::collections::HashMap<String, Vec<String>> {
        self.with_store(|store| store.tags_by_sound())
            .unwrap_or_default()
    }

    pub fn sound_tags(&self, sound_id: &str) -> Vec<String> {
        self.with_store(|store| store.sound_tags(sound_id))
            .unwrap_or_default()
    }

    pub fn search_sounds(&self, query: &str) -> Option<Vec<SoundRecord>> {
        self.with_store(|store| store.search_sounds(query))
            .ok()
            .flatten()
    }

    pub fn create_collection(&self, name: &str) -> Result<String, String> {
        self.with_store(|store| store.create_collection(name))
    }

    pub fn delete_collection(&self, id: &str) -> Result<(), String> {
        self.with_store(|store| store.delete_collection(id))
    }

    pub fn set_sound_collection(
        &self,
        sound_id: &str,
        collection_id: Option<&str>,
    ) -> Result<(), String> {
        self.with_store(|store| store.set_sound_collection(sound_id, collection_id))
    }

    pub fn set_sound_tags(&self, sound_id: &str, tags: &[String]) -> Result<Vec<String>, String> {
        self.with_store(|store| store.set_sound_tags(sound_id, tags))
    }

    fn with_store<T>(
        &self,
        operation: impl FnOnce(
            &crate::storage::SettingsStore,
        ) -> Result<T, crate::storage::StorageError>,
    ) -> Result<T, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        operation(store).map_err(|error| storage_error_message(&error))
    }

    pub fn sound_at_slot(&self, slot: i64) -> Result<Option<SoundRecord>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .sound_at_slot(slot)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn set_master_volume(&self, volume: f32) -> Result<(), String> {
        let volume = volume.clamp(0.0, 1.0);
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .set_master_volume(volume)
            .map_err(|error| storage_error_message(&error))?;
        self.audio
            .set_master_volume(volume)
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    pub fn app_capture_statuses(&self) -> Vec<AppCaptureStatus> {
        self.app_captures
            .lock()
            .map(|mut captures| {
                captures.retain(|capture| capture.status().running);
                captures.iter().map(ProcessCapture::status).collect()
            })
            .unwrap_or_default()
    }

    pub fn start_app_capture(
        &self,
        pid: u32,
        gain: f32,
        delay_ms: f32,
        route: &str,
    ) -> Result<Vec<AppCaptureStatus>, String> {
        let mut captures = self
            .app_captures
            .lock()
            .map_err(|_| "应用采集状态不可用".to_string())?;
        captures.retain(|capture| capture.status().pid != pid);
        let bus = crate::capture::AppBus::from_name(route);
        captures.push(ProcessCapture::start(pid, gain, delay_ms, bus)?);
        let statuses = captures.iter().map(ProcessCapture::status).collect();
        drop(captures);
        if let Some(process_name) = crate::occupancy::process_name_for_pid(pid) {
            let _ = self.with_store(|store| {
                store.save_app_capture_config(&AppCaptureConfig {
                    process_name,
                    gain,
                    delay_ms,
                    route: route.to_string(),
                })
            });
        }
        Ok(statuses)
    }

    pub fn set_app_capture_route(&self, pid: u32, route: &str) -> Vec<AppCaptureStatus> {
        let mut saved: Option<(f32, f32)> = None;
        if let Ok(captures) = self.app_captures.lock() {
            if let Some(capture) = captures.iter().find(|capture| capture.status().pid == pid) {
                capture.set_route(crate::capture::AppBus::from_name(route));
                let status = capture.status();
                saved = Some((status.gain, status.delay_ms));
            }
        }
        if let (Some((gain, delay_ms)), Some(process_name)) =
            (saved, crate::occupancy::process_name_for_pid(pid))
        {
            let _ = self.with_store(|store| {
                store.save_app_capture_config(&AppCaptureConfig {
                    process_name,
                    gain,
                    delay_ms,
                    route: route.to_string(),
                })
            });
        }
        self.app_capture_statuses()
    }

    pub fn saved_app_captures(&self) -> Vec<AppCaptureConfig> {
        self.with_store(|store| store.app_capture_configs())
            .unwrap_or_default()
    }

    pub fn restore_app_captures(&self) {
        let configs = self.saved_app_captures();
        for config in configs {
            let Some(pid) = crate::occupancy::pid_for_process_name(&config.process_name) else {
                continue;
            };
            let already_running = self
                .app_captures
                .lock()
                .map(|captures| captures.iter().any(|capture| capture.status().pid == pid))
                .unwrap_or(false);
            if already_running {
                continue;
            }
            if let Ok(mut captures) = self.app_captures.lock() {
                let bus = crate::capture::AppBus::from_name(&config.route);
                if let Ok(capture) = ProcessCapture::start(pid, config.gain, config.delay_ms, bus) {
                    captures.push(capture);
                }
            }
        }
    }

    pub fn set_app_capture_mute(&self, pid: u32, muted: bool) -> Vec<AppCaptureStatus> {
        if let Ok(captures) = self.app_captures.lock() {
            if let Some(capture) = captures.iter().find(|capture| capture.status().pid == pid) {
                capture.set_muted(muted);
            }
        }
        self.app_capture_statuses()
    }

    pub fn stop_app_capture(&self, pid: u32) -> Vec<AppCaptureStatus> {
        let removed = self.app_captures.lock().ok().and_then(|mut captures| {
            let index = captures
                .iter()
                .position(|capture| capture.status().pid == pid)?;
            Some(captures.remove(index))
        });
        if let Some(capture) = removed {
            if let Some(process_name) = crate::occupancy::process_name_for_pid(capture.status().pid)
            {
                let _ = self.with_store(|store| store.remove_app_capture_config(&process_name));
            }
        }
        self.app_capture_statuses()
    }

    pub fn stop_all_app_captures(&self) -> Vec<AppCaptureStatus> {
        let captures = self
            .app_captures
            .lock()
            .ok()
            .map(|mut guard| std::mem::take(&mut *guard));
        drop(captures);
        let _ = self.with_store(|store| store.clear_app_capture_configs());
        self.app_capture_statuses()
    }

    pub fn loopback_status(&self) -> LoopbackStatus {
        self.capture
            .lock()
            .ok()
            .and_then(|capture| capture.as_ref().map(LoopbackCapture::status))
            .unwrap_or_default()
    }

    pub fn start_loopback(&self) -> Result<LoopbackStatus, String> {
        let mut capture = self
            .capture
            .lock()
            .map_err(|_| "回环采集状态不可用".to_string())?;
        if capture.is_none() {
            *capture = Some(LoopbackCapture::start()?);
        }
        Ok(capture
            .as_ref()
            .map(LoopbackCapture::status)
            .unwrap_or_default())
    }

    pub fn stop_loopback(&self) -> LoopbackStatus {
        let capture = self.capture.lock().ok().and_then(|mut guard| guard.take());
        drop(capture);
        self.loopback_status()
    }

    pub fn voice_status(&self) -> VoiceStatus {
        let guard = self.voice.lock().ok();
        let enabled = guard.as_ref().is_some_and(|voice| voice.is_some());
        let audio = guard
            .as_ref()
            .and_then(|voice| voice.as_ref())
            .map(|voice| voice.info())
            .unwrap_or(AudioInfo {
                available: false,
                device_name: "语音输出未启用".to_string(),
                sample_rate: 48_000,
                channels: 2,
                error: None,
            });
        let (
            volume,
            device,
            delay_ms,
            soundboard_send,
            system_route,
            system_volume,
            system_muted,
            system_delay_ms,
        ) = self
            .storage
            .lock()
            .ok()
            .and_then(|storage| {
                let store = storage.as_ref()?;
                Some((
                    store.voice_volume().ok()?,
                    store.voice_device().ok().flatten(),
                    store.voice_delay_ms().ok()?,
                    store.soundboard_voice_enabled().ok()?,
                    store.system_voice_enabled().ok()?,
                    store.system_voice_volume().ok()?,
                    store.system_voice_muted().ok()?,
                    store.system_voice_delay_ms().ok()?,
                ))
            })
            .unwrap_or((1.0, None, 0.0, true, false, 1.0, false, 0.0));
        VoiceStatus {
            enabled,
            volume,
            device,
            delay_ms,
            soundboard_send,
            system_route,
            system_volume,
            system_muted,
            system_delay_ms,
            audio,
        }
    }

    pub fn soundboard_voice_enabled(&self) -> bool {
        self.storage
            .lock()
            .ok()
            .and_then(|storage| {
                storage
                    .as_ref()
                    .and_then(|store| store.soundboard_voice_enabled().ok())
            })
            .unwrap_or(true)
    }

    pub fn set_soundboard_voice_enabled(&self, enabled: bool) -> Result<VoiceStatus, String> {
        self.with_store(|store| store.set_soundboard_voice_enabled(enabled))?;
        Ok(self.voice_status())
    }

    pub fn set_system_voice_route(&self, enabled: bool) -> Result<VoiceStatus, String> {
        if enabled {
            let device = self.voice_status().device;
            let Some(device) = device else {
                return Err("系统声音路由需要先固定语音输出设备，不能跟随系统默认".to_string());
            };
            let default_output = crate::audio::list_audio_devices()
                .outputs
                .into_iter()
                .find(|output| output.is_default)
                .map(|output| output.name);
            if default_output.as_deref() == Some(device.as_str()) {
                return Err(
                    "语音输出等于系统默认输出，系统声音路由会形成回授；请换到虚拟音频线或其他设备"
                        .to_string(),
                );
            }
            if self.voice_engine().is_none() {
                return Err("请先启用语音输出".to_string());
            }
            let mut capture = self
                .capture
                .lock()
                .map_err(|_| "回环采集状态不可用".to_string())?;
            if capture.is_none() {
                *capture = Some(LoopbackCapture::start()?);
            }
            drop(capture);
            crate::capture::system_tap().clear();
            if let Some(voice) = self.voice_engine() {
                voice.set_system_route(true)?;
            }
            self.set_system_voice_enabled(true)?;
        } else {
            if let Some(voice) = self.voice_engine() {
                voice.set_system_route(false)?;
            }
            self.set_system_voice_enabled(false)?;
        }
        Ok(self.voice_status())
    }

    pub fn set_system_voice_volume(&self, volume: f32) -> Result<VoiceStatus, String> {
        let volume = volume.clamp(0.0, 1.0);
        self.with_store(|store| store.set_system_voice_volume(volume))?;
        let muted = self.voice_status().system_muted;
        if let Some(voice) = self.voice_engine() {
            voice.set_system_gain(if muted { 0.0 } else { volume })?;
        }
        Ok(self.voice_status())
    }

    pub fn set_system_voice_delay(&self, delay_ms: f32) -> Result<VoiceStatus, String> {
        let delay_ms = delay_ms.clamp(0.0, 500.0);
        self.with_store(|store| store.set_system_voice_delay_ms(delay_ms))?;
        if let Some(voice) = self.voice_engine() {
            voice.set_system_delay_ms(delay_ms)?;
        }
        Ok(self.voice_status())
    }

    pub fn set_system_voice_mute(&self, muted: bool) -> Result<VoiceStatus, String> {
        self.with_store(|store| store.set_system_voice_muted(muted))?;
        let volume = self.voice_status().system_volume;
        if let Some(voice) = self.voice_engine() {
            voice.set_system_gain(if muted { 0.0 } else { volume })?;
        }
        Ok(self.voice_status())
    }

    fn set_system_voice_enabled(&self, enabled: bool) -> Result<(), String> {
        self.with_store(|store| store.set_system_voice_enabled(enabled))
    }

    pub fn voice_engine(&self) -> Option<AudioEngine> {
        self.voice.lock().ok().and_then(|voice| voice.clone())
    }

    pub fn voice_volume(&self) -> f32 {
        self.storage
            .lock()
            .ok()
            .and_then(|storage| storage.as_ref().and_then(|store| store.voice_volume().ok()))
            .unwrap_or(1.0)
    }

    pub fn set_voice_config(
        &self,
        enabled: bool,
        device: Option<&str>,
        volume: f32,
        delay_ms: f32,
    ) -> Result<VoiceStatus, String> {
        let volume = volume.clamp(0.0, 1.0);
        let delay_ms = delay_ms.clamp(0.0, 500.0);
        let was_system_route = self
            .storage
            .lock()
            .ok()
            .and_then(|storage| {
                storage
                    .as_ref()
                    .and_then(|store| store.system_voice_enabled().ok())
            })
            .unwrap_or(false);
        {
            let guard = self
                .storage
                .lock()
                .map_err(|_| "设置存储不可用".to_string())?;
            let store = guard.as_ref().ok_or_else(|| {
                self.storage_error
                    .clone()
                    .unwrap_or_else(|| "设置存储不可用".to_string())
            })?;
            store
                .set_voice_enabled(enabled)
                .map_err(|error| storage_error_message(&error))?;
            store
                .set_voice_device(device)
                .map_err(|error| storage_error_message(&error))?;
            store
                .set_voice_volume(volume)
                .map_err(|error| storage_error_message(&error))?;
            store
                .set_voice_delay_ms(delay_ms)
                .map_err(|error| storage_error_message(&error))?;
            if !enabled {
                store
                    .set_system_voice_enabled(false)
                    .map_err(|error| storage_error_message(&error))?;
            }
        }
        let mut voice = self
            .voice
            .lock()
            .map_err(|_| "语音输出状态不可用".to_string())?;
        *voice = if enabled {
            let engine = AudioEngine::start_with_bus(volume, device.map(str::to_string), 2);
            let _ = engine.set_delay_ms(delay_ms);
            let _ = engine.set_system_route(was_system_route);
            let (gain, muted) = self
                .storage
                .lock()
                .ok()
                .and_then(|storage| {
                    let store = storage.as_ref()?;
                    Some((
                        store.system_voice_volume().ok()?,
                        store.system_voice_muted().ok()?,
                    ))
                })
                .unwrap_or((1.0, false));
            let _ = engine.set_system_gain(if muted { 0.0 } else { gain });
            let _ = engine.set_system_delay_ms(
                self.storage
                    .lock()
                    .ok()
                    .and_then(|storage| {
                        storage
                            .as_ref()
                            .and_then(|store| store.system_voice_delay_ms().ok())
                    })
                    .unwrap_or(0.0),
            );
            Some(engine)
        } else {
            None
        };
        drop(voice);
        if !enabled && was_system_route {
            let capture = self.capture.lock().ok().and_then(|mut guard| guard.take());
            drop(capture);
        }
        Ok(self.voice_status())
    }

    pub fn cache_sound(&self, id: &str, sound: crate::audio::SoundData) {
        let _ = self.audio.cache_sound(id, sound.clone());
        if let Some(voice) = self.voice_engine() {
            let _ = voice.cache_sound(id, sound);
        }
    }

    pub fn soundboard_slots(&self) -> Result<Vec<SlotRecord>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store.slots().map_err(|error| storage_error_message(&error))
    }

    pub fn sound_count(&self) -> i64 {
        self.storage
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().and_then(|store| store.sound_count().ok()))
            .unwrap_or(0)
    }

    pub fn find_sound(&self, id: &str) -> Result<Option<SoundRecord>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .find_sound(id)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn add_sound(&self, sound: &SoundRecord) -> Result<(), String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .add_sound(sound)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn find_sound_by_path(&self, path: &str) -> Result<Option<SoundRecord>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .find_sound_by_path(path)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn slot_for_sound(&self, sound_id: &str) -> Result<Option<i64>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .slot_for_sound(sound_id)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn first_empty_slot(&self) -> Result<Option<i64>, String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .first_empty_slot()
            .map_err(|error| storage_error_message(&error))
    }

    pub fn assign_slot(&self, slot: i64, sound_id: &str) -> Result<(), String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .assign_slot(slot, sound_id)
            .map_err(|error| storage_error_message(&error))
    }

    pub fn clear_slot(&self, slot: i64) -> Result<(), String> {
        let guard = self
            .storage
            .lock()
            .map_err(|_| "设置存储不可用".to_string())?;
        let store = guard.as_ref().ok_or_else(|| {
            self.storage_error
                .clone()
                .unwrap_or_else(|| "设置存储不可用".to_string())
        })?;
        store
            .clear_slot(slot)
            .map_err(|error| storage_error_message(&error))
    }
}

fn storage_error_message(error: &StorageError) -> String {
    match error {
        StorageError::SchemaNewer { found, supported } => {
            format!("数据库版本 {found} 高于当前应用支持的版本 {supported}。请升级 Auralis。")
        }
        other => format!("设置存储不可用：{other}"),
    }
}

fn load_install_meta(path: &Path, warnings: &mut Vec<String>) -> InstallMeta {
    match std::fs::read_to_string(path) {
        Ok(raw) => match serde_json::from_str::<InstallMeta>(&raw) {
            Ok(meta) if !meta.install_id.trim().is_empty() => meta,
            Ok(_) => {
                warnings.push("安装元信息缺少 installId，已重建。".to_string());
                InstallMeta::default()
            }
            Err(error) => {
                warnings.push(format!("安装元信息无法解析，已重建：{error}"));
                InstallMeta::default()
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => InstallMeta::default(),
        Err(error) => {
            warnings.push(format!("无法读取安装元信息：{error}"));
            InstallMeta::default()
        }
    }
}

fn write_install_meta(path: &Path, meta: &InstallMeta) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_vec_pretty(meta).map_err(std::io::Error::other)?;
    let temp = path.with_extension("json.tmp");
    let result = (|| -> std::io::Result<()> {
        let mut file = std::fs::File::create(&temp)?;
        file.write_all(&json)?;
        file.sync_all()?;
        std::fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result
}
