use std::collections::HashMap;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const SCHEMA_VERSION: i64 = 5;
pub const SOUNDBOARD_SLOTS: i64 = 16;
const GLOBAL_HOTKEY_DEFAULTS: [&str; 16] = [
    "CommandOrControl+Alt+1",
    "CommandOrControl+Alt+2",
    "CommandOrControl+Alt+3",
    "CommandOrControl+Alt+4",
    "CommandOrControl+Alt+Q",
    "CommandOrControl+Alt+W",
    "CommandOrControl+Alt+E",
    "CommandOrControl+Alt+R",
    "CommandOrControl+Alt+A",
    "CommandOrControl+Alt+S",
    "CommandOrControl+Alt+D",
    "CommandOrControl+Alt+F",
    "CommandOrControl+Alt+Z",
    "CommandOrControl+Alt+X",
    "CommandOrControl+Alt+C",
    "CommandOrControl+Alt+V",
];
const TRANSPORT_HOTKEY_DEFAULTS: [&str; 4] = [
    "CommandOrControl+Alt+F5",
    "CommandOrControl+Alt+F6",
    "CommandOrControl+Alt+F7",
    "CommandOrControl+Alt+F8",
];
const VALID_THEMES: [&str; 3] = ["system", "light", "dark"];

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("database error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("database schema is newer ({found}) than this build supports ({supported})")]
    SchemaNewer { found: i64, supported: i64 },
    #[error("invalid theme value: {0}")]
    InvalidTheme(String),
    #[error("invalid soundboard slot: {0}")]
    InvalidSlot(i64),
    #[error("invalid volume: {0}")]
    InvalidVolume(f32),
    #[error("invalid global hotkey binding: {0}")]
    InvalidHotkey(String),
    #[error("collection name is empty")]
    InvalidCollection,
    #[error("collection name already exists")]
    DuplicateCollection,
    #[error("tag is too long or too many tags")]
    InvalidTag,
    #[error("invalid JSON in media metadata: {0}")]
    Json(#[from] serde_json::Error),
    #[error("database I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppCaptureConfig {
    pub process_name: String,
    pub gain: f32,
    pub delay_ms: f32,
    pub route: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundRecord {
    pub id: String,
    pub path: String,
    pub title: String,
    pub duration_ms: i64,
    pub sample_rate: u32,
    pub channels: u16,
    pub peaks: Vec<f32>,
    pub added_at: i64,
    pub collection_id: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub has_cover: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionRecord {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagRecord {
    pub name: String,
    pub count: i64,
}

#[derive(Debug, Clone)]
pub struct FingerprintRecord {
    pub sound_id: String,
    pub hash: String,
}

#[derive(Debug, Clone)]
pub struct SlotRecord {
    pub slot: i64,
    pub sound: Option<SoundRecord>,
}

pub struct SettingsStore {
    conn: Connection,
}

impl SettingsStore {
    pub fn open(path: &Path) -> Result<Self, StorageError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.busy_timeout(std::time::Duration::from_secs(2))?;
        let _ = conn.pragma_update(None, "journal_mode", "WAL");
        conn.pragma_update(None, "foreign_keys", "ON")?;
        let store = Self { conn };
        store.migrate()?;
        Ok(store)
    }

    fn migrate(&self) -> Result<(), StorageError> {
        let current: i64 = self
            .conn
            .pragma_query_value(None, "user_version", |row| row.get(0))?;

        if current > SCHEMA_VERSION {
            return Err(StorageError::SchemaNewer {
                found: current,
                supported: SCHEMA_VERSION,
            });
        }

        if current < 1 {
            self.conn.execute_batch(
                r#"
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY NOT NULL,
                    value TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                "#,
            )?;
        }

        if current < 2 {
            self.conn.execute_batch(
                r#"
                CREATE TABLE IF NOT EXISTS sounds (
                    id TEXT PRIMARY KEY NOT NULL,
                    path TEXT NOT NULL UNIQUE,
                    title TEXT NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    sample_rate INTEGER NOT NULL,
                    channels INTEGER NOT NULL,
                    peaks TEXT NOT NULL,
                    added_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS soundboard_slots (
                    slot INTEGER PRIMARY KEY NOT NULL CHECK(slot >= 0 AND slot < 16),
                    sound_id TEXT REFERENCES sounds(id) ON DELETE SET NULL
                );
                "#,
            )?;
            for slot in 0..SOUNDBOARD_SLOTS {
                self.conn.execute(
                    "INSERT OR IGNORE INTO soundboard_slots (slot, sound_id) VALUES (?1, NULL)",
                    params![slot],
                )?;
            }
            self.conn.pragma_update(None, "user_version", 2)?;
        }

        if current < 3 {
            self.conn.execute_batch(
                r#"
                CREATE TABLE IF NOT EXISTS collections (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL,
                    parent_id TEXT REFERENCES collections(id) ON DELETE CASCADE,
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );
                ALTER TABLE sounds ADD COLUMN collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL;
                CREATE TABLE IF NOT EXISTS tags (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL UNIQUE COLLATE NOCASE
                );
                CREATE TABLE IF NOT EXISTS sound_tags (
                    sound_id TEXT NOT NULL REFERENCES sounds(id) ON DELETE CASCADE,
                    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
                    PRIMARY KEY (sound_id, tag_id)
                );
                CREATE INDEX IF NOT EXISTS idx_sounds_collection ON sounds(collection_id);
                CREATE INDEX IF NOT EXISTS idx_sound_tags_tag ON sound_tags(tag_id);
                "#,
            )?;
            // FTS5 is an accelerator, not a hard dependency. If the bundled
            // SQLite build lacks trigram/FTS5, the library falls back to
            // in-memory filtering.
            let _ = self.conn.execute_batch(
                r#"
                CREATE VIRTUAL TABLE IF NOT EXISTS sounds_fts USING fts5(
                    title,
                    path,
                    content='sounds',
                    content_rowid='rowid',
                    tokenize='trigram'
                );
                CREATE TRIGGER IF NOT EXISTS sounds_fts_ai AFTER INSERT ON sounds BEGIN
                    INSERT INTO sounds_fts(rowid, title, path) VALUES (new.rowid, new.title, new.path);
                END;
                CREATE TRIGGER IF NOT EXISTS sounds_fts_ad AFTER DELETE ON sounds BEGIN
                    INSERT INTO sounds_fts(sounds_fts, rowid, title, path) VALUES ('delete', old.rowid, old.title, old.path);
                END;
                CREATE TRIGGER IF NOT EXISTS sounds_fts_au AFTER UPDATE ON sounds BEGIN
                    INSERT INTO sounds_fts(sounds_fts, rowid, title, path) VALUES ('delete', old.rowid, old.title, old.path);
                    INSERT INTO sounds_fts(rowid, title, path) VALUES (new.rowid, new.title, new.path);
                END;
                INSERT INTO sounds_fts(sounds_fts) VALUES ('rebuild');
                "#,
            );
            self.conn.pragma_update(None, "user_version", 3)?;
        }

        if current < 4 {
            self.conn.execute_batch(
                r#"
                CREATE TABLE IF NOT EXISTS sound_fingerprints (
                    sound_id TEXT PRIMARY KEY NOT NULL REFERENCES sounds(id) ON DELETE CASCADE,
                    hash TEXT NOT NULL,
                    size INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_sound_fingerprints_hash ON sound_fingerprints(hash);
                "#,
            )?;
            self.conn.pragma_update(None, "user_version", 4)?;
        }

        if current < 5 {
            self.conn.execute_batch(
                r#"
                ALTER TABLE sounds ADD COLUMN artist TEXT;
                ALTER TABLE sounds ADD COLUMN album TEXT;
                ALTER TABLE sounds ADD COLUMN cover_mime TEXT;
                ALTER TABLE sounds ADD COLUMN cover_data BLOB;
                CREATE TABLE IF NOT EXISTS sound_file_state (
                    sound_id TEXT PRIMARY KEY NOT NULL REFERENCES sounds(id) ON DELETE CASCADE,
                    mtime INTEGER NOT NULL,
                    size INTEGER NOT NULL
                );
                "#,
            )?;
            self.conn.pragma_update(None, "user_version", 5)?;
        }

        Ok(())
    }

    pub fn onboarding_seen(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'onboarding_seen'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("true"))
    }

    pub fn set_onboarding_seen(&self, seen: bool) -> Result<(), StorageError> {
        self.set_setting("onboarding_seen", if seen { "true" } else { "false" })
    }

    pub fn uninstall_keep_data(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'uninstall_keep_data'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("true"))
    }

    pub fn set_uninstall_keep_data(&self, keep: bool) -> Result<(), StorageError> {
        self.set_setting("uninstall_keep_data", if keep { "true" } else { "false" })
    }

    pub fn theme(&self) -> Result<String, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'theme'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .filter(|theme| VALID_THEMES.contains(&theme.as_str()))
            .unwrap_or_else(|| "system".to_string()))
    }

    pub fn set_theme(&self, theme: &str) -> Result<(), StorageError> {
        if !VALID_THEMES.contains(&theme) {
            return Err(StorageError::InvalidTheme(theme.to_string()));
        }
        self.set_setting("theme", theme)?;
        Ok(())
    }

    pub fn output_device(&self) -> Result<Option<String>, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'output_device'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.filter(|name| !name.trim().is_empty()))
    }

    pub fn set_output_device(&self, name: Option<&str>) -> Result<(), StorageError> {
        match name {
            Some(name) if !name.trim().is_empty() => self.set_setting("output_device", name),
            _ => {
                self.conn
                    .execute("DELETE FROM settings WHERE key = 'output_device'", [])?;
                Ok(())
            }
        }
    }

    pub fn system_voice_delay_ms(&self) -> Result<f32, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'system_voice_delay_ms'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|value| value.parse::<f32>().ok())
            .unwrap_or(0.0)
            .clamp(0.0, 500.0))
    }

    pub fn set_system_voice_delay_ms(&self, delay_ms: f32) -> Result<(), StorageError> {
        self.set_setting(
            "system_voice_delay_ms",
            &format!("{:.1}", delay_ms.clamp(0.0, 500.0)),
        )
    }

    pub fn system_voice_muted(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'system_voice_muted'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("true"))
    }

    pub fn set_system_voice_muted(&self, muted: bool) -> Result<(), StorageError> {
        self.set_setting("system_voice_muted", if muted { "true" } else { "false" })
    }

    pub fn system_voice_volume(&self) -> Result<f32, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'system_voice_volume'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|value| value.parse::<f32>().ok())
            .unwrap_or(1.0)
            .clamp(0.0, 1.0))
    }

    pub fn set_system_voice_volume(&self, volume: f32) -> Result<(), StorageError> {
        self.set_setting(
            "system_voice_volume",
            &format!("{:.4}", volume.clamp(0.0, 1.0)),
        )
    }

    pub fn system_voice_enabled(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'system_voice_enabled'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("true"))
    }

    pub fn set_system_voice_enabled(&self, enabled: bool) -> Result<(), StorageError> {
        self.set_setting(
            "system_voice_enabled",
            if enabled { "true" } else { "false" },
        )
    }

    pub fn soundboard_voice_enabled(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'soundboard_voice_enabled'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() != Some("false"))
    }

    pub fn set_soundboard_voice_enabled(&self, enabled: bool) -> Result<(), StorageError> {
        self.set_setting(
            "soundboard_voice_enabled",
            if enabled { "true" } else { "false" },
        )
    }

    pub fn voice_enabled(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'voice_enabled'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("true"))
    }

    pub fn set_voice_enabled(&self, enabled: bool) -> Result<(), StorageError> {
        self.set_setting("voice_enabled", if enabled { "true" } else { "false" })
    }

    pub fn voice_device(&self) -> Result<Option<String>, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'voice_device'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.filter(|name| !name.trim().is_empty()))
    }

    pub fn set_voice_device(&self, name: Option<&str>) -> Result<(), StorageError> {
        match name {
            Some(name) if !name.trim().is_empty() => self.set_setting("voice_device", name),
            _ => {
                self.conn
                    .execute("DELETE FROM settings WHERE key = 'voice_device'", [])?;
                Ok(())
            }
        }
    }

    pub fn voice_delay_ms(&self) -> Result<f32, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'voice_delay_ms'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|value| value.parse::<f32>().ok())
            .unwrap_or(0.0)
            .clamp(0.0, 500.0))
    }

    pub fn set_voice_delay_ms(&self, delay_ms: f32) -> Result<(), StorageError> {
        self.set_setting(
            "voice_delay_ms",
            &format!("{:.1}", delay_ms.clamp(0.0, 500.0)),
        )
    }

    pub fn voice_volume(&self) -> Result<f32, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'voice_volume'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|value| value.parse::<f32>().ok())
            .unwrap_or(1.0)
            .clamp(0.0, 1.0))
    }

    pub fn set_voice_volume(&self, volume: f32) -> Result<(), StorageError> {
        self.set_setting("voice_volume", &format!("{:.4}", volume.clamp(0.0, 1.0)))
    }

    pub fn global_hotkeys_enabled(&self) -> Result<bool, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'global_hotkeys_enabled'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("true"))
    }

    pub fn set_global_hotkeys_enabled(&self, enabled: bool) -> Result<(), StorageError> {
        self.set_setting(
            "global_hotkeys_enabled",
            if enabled { "true" } else { "false" },
        )
    }

    pub fn global_hotkey_bindings(&self) -> Result<Vec<String>, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'global_hotkey_bindings'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let bindings = value
            .and_then(|value| serde_json::from_str::<Vec<String>>(&value).ok())
            .filter(|bindings| bindings.len() == GLOBAL_HOTKEY_DEFAULTS.len())
            .unwrap_or_else(|| {
                GLOBAL_HOTKEY_DEFAULTS
                    .iter()
                    .map(|value| (*value).to_string())
                    .collect()
            });
        Ok(bindings)
    }

    pub fn set_global_hotkey_bindings(
        &self,
        bindings: &[String],
    ) -> Result<Vec<String>, StorageError> {
        if bindings.len() != GLOBAL_HOTKEY_DEFAULTS.len() {
            return Err(StorageError::InvalidHotkey(format!(
                "expected {} bindings, got {}",
                GLOBAL_HOTKEY_DEFAULTS.len(),
                bindings.len()
            )));
        }
        let normalized: Vec<String> = bindings
            .iter()
            .map(|value| value.trim().to_string())
            .collect();
        let mut seen = std::collections::HashSet::new();
        for binding in &normalized {
            if binding.is_empty() {
                continue;
            }
            let key = binding.to_ascii_lowercase();
            if !seen.insert(key) {
                return Err(StorageError::InvalidHotkey(format!(
                    "duplicate binding: {binding}"
                )));
            }
        }
        for binding in self.global_transport_hotkey_bindings()? {
            if binding.is_empty() {
                continue;
            }
            let key = binding.to_ascii_lowercase();
            if !seen.insert(key) {
                return Err(StorageError::InvalidHotkey(format!(
                    "duplicate transport binding: {binding}"
                )));
            }
        }
        self.set_setting(
            "global_hotkey_bindings",
            &serde_json::to_string(&normalized)?,
        )?;
        Ok(normalized)
    }

    pub fn global_transport_hotkey_bindings(&self) -> Result<Vec<String>, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'global_transport_hotkey_bindings'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let bindings = value
            .and_then(|value| serde_json::from_str::<Vec<String>>(&value).ok())
            .filter(|bindings| bindings.len() == TRANSPORT_HOTKEY_DEFAULTS.len())
            .unwrap_or_else(|| {
                TRANSPORT_HOTKEY_DEFAULTS
                    .iter()
                    .map(|value| (*value).to_string())
                    .collect()
            });
        Ok(bindings)
    }

    pub fn set_global_transport_hotkey_bindings(
        &self,
        bindings: &[String],
    ) -> Result<Vec<String>, StorageError> {
        if bindings.len() != TRANSPORT_HOTKEY_DEFAULTS.len() {
            return Err(StorageError::InvalidHotkey(format!(
                "expected {} transport bindings, got {}",
                TRANSPORT_HOTKEY_DEFAULTS.len(),
                bindings.len()
            )));
        }
        let normalized: Vec<String> = bindings
            .iter()
            .map(|value| value.trim().to_string())
            .collect();
        let mut seen = std::collections::HashSet::new();
        for binding in self.global_hotkey_bindings()? {
            if !binding.is_empty() {
                seen.insert(binding.to_ascii_lowercase());
            }
        }
        for binding in &normalized {
            if binding.is_empty() {
                continue;
            }
            let key = binding.to_ascii_lowercase();
            if !seen.insert(key) {
                return Err(StorageError::InvalidHotkey(format!(
                    "duplicate binding: {binding}"
                )));
            }
        }
        self.set_setting(
            "global_transport_hotkey_bindings",
            &serde_json::to_string(&normalized)?,
        )?;
        Ok(normalized)
    }

    pub fn app_capture_configs(&self) -> Result<Vec<AppCaptureConfig>, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_capture_configs'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|value| serde_json::from_str::<Vec<AppCaptureConfig>>(&value).ok())
            .unwrap_or_default())
    }

    pub fn save_app_capture_config(&self, config: &AppCaptureConfig) -> Result<(), StorageError> {
        let mut configs = self.app_capture_configs()?;
        configs.retain(|item| !item.process_name.eq_ignore_ascii_case(&config.process_name));
        configs.push(config.clone());
        self.set_setting("app_capture_configs", &serde_json::to_string(&configs)?)
    }

    pub fn remove_app_capture_config(&self, process_name: &str) -> Result<(), StorageError> {
        let mut configs = self.app_capture_configs()?;
        configs.retain(|item| !item.process_name.eq_ignore_ascii_case(process_name));
        self.set_setting("app_capture_configs", &serde_json::to_string(&configs)?)
    }

    pub fn clear_app_capture_configs(&self) -> Result<(), StorageError> {
        self.set_setting("app_capture_configs", "[]")
    }

    pub fn sound_at_slot(&self, slot: i64) -> Result<Option<SoundRecord>, StorageError> {
        if !(0..SOUNDBOARD_SLOTS).contains(&slot) {
            return Err(StorageError::InvalidSlot(slot));
        }
        let sound_id: Option<String> = self
            .conn
            .query_row(
                "SELECT sound_id FROM soundboard_slots WHERE slot = ?1",
                params![slot],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        match sound_id {
            Some(id) => self.find_sound(&id),
            None => Ok(None),
        }
    }

    pub fn master_volume(&self) -> Result<f32, StorageError> {
        let value: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'master_volume'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|value| value.parse::<f32>().ok())
            .filter(|value| value.is_finite())
            .unwrap_or(1.0)
            .clamp(0.0, 1.0))
    }

    pub fn set_master_volume(&self, volume: f32) -> Result<(), StorageError> {
        if !volume.is_finite() {
            return Err(StorageError::InvalidVolume(volume));
        }
        self.set_setting("master_volume", &format!("{:.4}", volume.clamp(0.0, 1.0)))
    }

    fn set_setting(&self, key: &str, value: &str) -> Result<(), StorageError> {
        let now = unix_seconds();
        self.conn.execute(
            r#"
            INSERT INTO settings (key, value, updated_at)
            VALUES (?1, ?2, ?3)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            "#,
            params![key, value, now],
        )?;
        Ok(())
    }

    pub fn schema_version(&self) -> Result<i64, StorageError> {
        Ok(self
            .conn
            .pragma_query_value(None, "user_version", |row| row.get(0))?)
    }

    pub fn add_sound(&self, sound: &SoundRecord) -> Result<(), StorageError> {
        let peaks = serde_json::to_string(&sound.peaks)?;
        self.conn.execute(
            r#"
            INSERT INTO sounds (id, path, title, duration_ms, sample_rate, channels, peaks, added_at, collection_id, artist, album)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
            "#,
            params![
                &sound.id,
                &sound.path,
                &sound.title,
                sound.duration_ms,
                sound.sample_rate,
                sound.channels,
                peaks,
                sound.added_at,
                sound.collection_id,
                sound.artist,
                sound.album
            ],
        )?;
        Ok(())
    }

    pub fn find_sound(&self, id: &str) -> Result<Option<SoundRecord>, StorageError> {
        self.find_sound_where("id", id)
    }

    pub fn find_sound_by_path(&self, path: &str) -> Result<Option<SoundRecord>, StorageError> {
        self.find_sound_where("path", path)
    }

    fn find_sound_where(
        &self,
        column: &str,
        value: &str,
    ) -> Result<Option<SoundRecord>, StorageError> {
        // The column name is selected by the caller from the two hard-coded
        // methods above, never from user input.
        let sql = format!(
            "SELECT id, path, title, duration_ms, sample_rate, channels, peaks, added_at, collection_id, artist, album, CASE WHEN cover_data IS NOT NULL THEN 1 ELSE 0 END FROM sounds WHERE {column} = ?1"
        );
        let row = self
            .conn
            .query_row(&sql, params![value], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, i64>(3)?,
                    row.get::<_, u32>(4)?,
                    row.get::<_, u16>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, i64>(7)?,
                    row.get::<_, Option<String>>(8)?,
                    row.get::<_, Option<String>>(9)?,
                    row.get::<_, Option<String>>(10)?,
                    row.get::<_, bool>(11)?,
                ))
            })
            .optional()?;
        row.map(sound_from_row).transpose()
    }

    pub fn slots(&self) -> Result<Vec<SlotRecord>, StorageError> {
        let mut stmt = self
            .conn
            .prepare("SELECT slot, sound_id FROM soundboard_slots ORDER BY slot")?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, Option<String>>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mut slots = Vec::with_capacity(SOUNDBOARD_SLOTS as usize);
        for (slot, sound_id) in rows {
            let sound = match sound_id {
                Some(id) => self.find_sound(&id)?,
                None => None,
            };
            slots.push(SlotRecord { slot, sound });
        }
        Ok(slots)
    }

    pub fn slot_for_sound(&self, sound_id: &str) -> Result<Option<i64>, StorageError> {
        Ok(self
            .conn
            .query_row(
                "SELECT slot FROM soundboard_slots WHERE sound_id = ?1 ORDER BY slot LIMIT 1",
                params![sound_id],
                |row| row.get(0),
            )
            .optional()?)
    }

    pub fn first_empty_slot(&self) -> Result<Option<i64>, StorageError> {
        Ok(self
            .conn
            .query_row(
                "SELECT slot FROM soundboard_slots WHERE sound_id IS NULL ORDER BY slot LIMIT 1",
                [],
                |row| row.get(0),
            )
            .optional()?)
    }

    pub fn assign_slot(&self, slot: i64, sound_id: &str) -> Result<(), StorageError> {
        if !(0..SOUNDBOARD_SLOTS).contains(&slot) {
            return Err(StorageError::InvalidSlot(slot));
        }
        self.conn.execute(
            "UPDATE soundboard_slots SET sound_id = ?1 WHERE slot = ?2",
            params![sound_id, slot],
        )?;
        Ok(())
    }

    pub fn clear_slot(&self, slot: i64) -> Result<(), StorageError> {
        if !(0..SOUNDBOARD_SLOTS).contains(&slot) {
            return Err(StorageError::InvalidSlot(slot));
        }
        self.conn.execute(
            "UPDATE soundboard_slots SET sound_id = NULL WHERE slot = ?1",
            params![slot],
        )?;
        Ok(())
    }

    pub fn all_sounds(&self) -> Result<Vec<SoundRecord>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, path, title, duration_ms, sample_rate, channels, peaks, added_at, collection_id, artist, album, CASE WHEN cover_data IS NOT NULL THEN 1 ELSE 0 END FROM sounds ORDER BY added_at DESC, title COLLATE NOCASE ASC",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, i64>(3)?,
                    row.get::<_, u32>(4)?,
                    row.get::<_, u16>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, i64>(7)?,
                    row.get::<_, Option<String>>(8)?,
                    row.get::<_, Option<String>>(9)?,
                    row.get::<_, Option<String>>(10)?,
                    row.get::<_, bool>(11)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows.into_iter().map(sound_from_row).collect()
    }

    pub fn assign_sound_to_slot(&self, slot: i64, sound_id: &str) -> Result<(), StorageError> {
        if !(0..SOUNDBOARD_SLOTS).contains(&slot) {
            return Err(StorageError::InvalidSlot(slot));
        }
        self.conn.execute(
            "UPDATE soundboard_slots SET sound_id = NULL WHERE sound_id = ?1",
            params![sound_id],
        )?;
        self.conn.execute(
            "UPDATE soundboard_slots SET sound_id = ?1 WHERE slot = ?2",
            params![sound_id, slot],
        )?;
        Ok(())
    }

    pub fn move_sounds_to_collection(
        &self,
        ids: &[String],
        collection_id: Option<&str>,
    ) -> Result<(), StorageError> {
        if ids.is_empty() {
            return Ok(());
        }
        let tx = self.conn.unchecked_transaction()?;
        for id in ids {
            tx.execute(
                "UPDATE sounds SET collection_id = ?1 WHERE id = ?2",
                params![collection_id, id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove_sounds(&self, ids: &[String]) -> Result<(), StorageError> {
        if ids.is_empty() {
            return Ok(());
        }
        let tx = self.conn.unchecked_transaction()?;
        for id in ids {
            tx.execute(
                "UPDATE soundboard_slots SET sound_id = NULL WHERE sound_id = ?1",
                params![id],
            )?;
            tx.execute("DELETE FROM sounds WHERE id = ?1", params![id])?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove_sound(&self, id: &str) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE soundboard_slots SET sound_id = NULL WHERE sound_id = ?1",
            params![id],
        )?;
        self.conn
            .execute("DELETE FROM sounds WHERE id = ?1", params![id])?;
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
    ) -> Result<(), StorageError> {
        let peaks = serde_json::to_string(peaks)?;
        self.conn.execute(
            "UPDATE sounds SET path = ?1, duration_ms = ?2, sample_rate = ?3, channels = ?4, peaks = ?5 WHERE id = ?6",
            params![path, duration_ms, sample_rate, channels, peaks, id],
        )?;
        Ok(())
    }

    pub fn set_fingerprint(
        &self,
        sound_id: &str,
        hash: &str,
        size: i64,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "INSERT INTO sound_fingerprints (sound_id, hash, size, updated_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(sound_id) DO UPDATE SET hash = excluded.hash, size = excluded.size, updated_at = excluded.updated_at",
            params![sound_id, hash, size, unix_seconds()],
        )?;
        Ok(())
    }

    pub fn fingerprints(&self) -> Result<HashMap<String, FingerprintRecord>, StorageError> {
        let mut stmt = self
            .conn
            .prepare("SELECT sound_id, hash FROM sound_fingerprints")?;
        let rows = stmt
            .query_map([], |row| {
                Ok(FingerprintRecord {
                    sound_id: row.get(0)?,
                    hash: row.get(1)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows
            .into_iter()
            .map(|record| (record.sound_id.clone(), record))
            .collect())
    }

    pub fn collections(&self) -> Result<Vec<CollectionRecord>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT c.id, c.name, c.parent_id, COUNT(s.id) FROM collections c LEFT JOIN sounds s ON s.collection_id = c.id GROUP BY c.id ORDER BY c.position, c.name COLLATE NOCASE",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(CollectionRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    parent_id: row.get(2)?,
                    count: row.get(3)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn create_collection(&self, name: &str) -> Result<String, StorageError> {
        let name = name.trim();
        if name.is_empty() {
            return Err(StorageError::InvalidCollection);
        }
        let duplicate: Option<String> = self
            .conn
            .query_row(
                "SELECT id FROM collections WHERE name = ?1 COLLATE NOCASE",
                params![name],
                |row| row.get(0),
            )
            .optional()?;
        if duplicate.is_some() {
            return Err(StorageError::DuplicateCollection);
        }
        let id = Uuid::new_v4().to_string();
        let next: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM collections",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);
        self.conn.execute(
            "INSERT INTO collections (id, name, parent_id, position, created_at) VALUES (?1, ?2, NULL, ?3, ?4)",
            params![id, name, next, unix_seconds()],
        )?;
        Ok(id)
    }

    pub fn delete_collection(&self, id: &str) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE sounds SET collection_id = NULL WHERE collection_id = ?1",
            params![id],
        )?;
        self.conn
            .execute("DELETE FROM collections WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn set_sound_collection(
        &self,
        sound_id: &str,
        collection_id: Option<&str>,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE sounds SET collection_id = ?1 WHERE id = ?2",
            params![collection_id, sound_id],
        )?;
        Ok(())
    }

    pub fn tags(&self) -> Result<Vec<TagRecord>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT t.name, COUNT(st.sound_id) FROM tags t LEFT JOIN sound_tags st ON st.tag_id = t.id GROUP BY t.id ORDER BY t.name COLLATE NOCASE",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(TagRecord {
                    name: row.get(0)?,
                    count: row.get(1)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn tags_by_sound(&self) -> Result<HashMap<String, Vec<String>>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT st.sound_id, t.name FROM sound_tags st JOIN tags t ON st.tag_id = t.id ORDER BY t.name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut map: HashMap<String, Vec<String>> = HashMap::new();
        for row in rows {
            let (sound_id, tag) = row?;
            map.entry(sound_id).or_default().push(tag);
        }
        Ok(map)
    }

    pub fn sound_tags(&self, sound_id: &str) -> Result<Vec<String>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT t.name FROM tags t JOIN sound_tags st ON st.tag_id = t.id WHERE st.sound_id = ?1 ORDER BY t.name COLLATE NOCASE",
        )?;
        let rows = stmt
            .query_map(params![sound_id], |row| row.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        Ok(rows)
    }

    pub fn set_sound_tags(
        &self,
        sound_id: &str,
        tags: &[String],
    ) -> Result<Vec<String>, StorageError> {
        let mut normalized = Vec::new();
        for tag in tags {
            let tag = tag.trim();
            if tag.is_empty() {
                continue;
            }
            if tag.chars().count() > 32 {
                return Err(StorageError::InvalidTag);
            }
            if normalized
                .iter()
                .any(|existing: &String| existing.eq_ignore_ascii_case(tag))
            {
                continue;
            }
            normalized.push(tag.to_string());
            if normalized.len() >= 12 {
                break;
            }
        }
        self.conn.execute(
            "DELETE FROM sound_tags WHERE sound_id = ?1",
            params![sound_id],
        )?;
        for tag in &normalized {
            let existing: Option<String> = self
                .conn
                .query_row(
                    "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE",
                    params![tag],
                    |row| row.get(0),
                )
                .optional()?;
            let tag_id = match existing {
                Some(id) => id,
                None => {
                    let id = Uuid::new_v4().to_string();
                    self.conn.execute(
                        "INSERT INTO tags (id, name) VALUES (?1, ?2)",
                        params![id, tag],
                    )?;
                    id
                }
            };
            self.conn.execute(
                "INSERT OR IGNORE INTO sound_tags (sound_id, tag_id) VALUES (?1, ?2)",
                params![sound_id, tag_id],
            )?;
        }
        self.conn.execute(
            "DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM sound_tags WHERE sound_tags.tag_id = tags.id)",
            [],
        )?;
        self.sound_tags(sound_id)
    }

    pub fn file_state(&self, sound_id: &str) -> Result<Option<(i64, i64)>, StorageError> {
        Ok(self
            .conn
            .query_row(
                "SELECT mtime, size FROM sound_file_state WHERE sound_id = ?1",
                params![sound_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?)
    }

    pub fn set_file_state(
        &self,
        sound_id: &str,
        mtime: i64,
        size: i64,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            r#"
            INSERT INTO sound_file_state (sound_id, mtime, size)
            VALUES (?1, ?2, ?3)
            ON CONFLICT(sound_id) DO UPDATE SET mtime = excluded.mtime, size = excluded.size
            "#,
            params![sound_id, mtime, size],
        )?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_scanned_sound(
        &self,
        id: &str,
        title: &str,
        duration_ms: i64,
        sample_rate: u32,
        channels: u16,
        peaks: &[f32],
        artist: Option<&str>,
        album: Option<&str>,
        cover_mime: Option<&str>,
        cover_data: Option<&[u8]>,
    ) -> Result<(), StorageError> {
        let peaks = serde_json::to_string(peaks)?;
        self.conn.execute(
            r#"
            UPDATE sounds
            SET title = ?1, duration_ms = ?2, sample_rate = ?3, channels = ?4, peaks = ?5,
                artist = ?6, album = ?7, cover_mime = ?8, cover_data = ?9
            WHERE id = ?10
            "#,
            params![
                title,
                duration_ms,
                sample_rate,
                channels,
                peaks,
                artist,
                album,
                cover_mime,
                cover_data,
                id
            ],
        )?;
        Ok(())
    }

    pub fn set_sound_cover(
        &self,
        sound_id: &str,
        mime: &str,
        data: &[u8],
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE sounds SET cover_mime = ?1, cover_data = ?2 WHERE id = ?3",
            params![mime, data, sound_id],
        )?;
        Ok(())
    }

    pub fn sound_cover(&self, sound_id: &str) -> Result<Option<(String, Vec<u8>)>, StorageError> {
        Ok(self
            .conn
            .query_row(
                "SELECT cover_mime, cover_data FROM sounds WHERE id = ?1 AND cover_data IS NOT NULL",
                params![sound_id],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?)),
            )
            .optional()?)
    }

    pub fn search_sounds(&self, query: &str) -> Result<Option<Vec<SoundRecord>>, StorageError> {
        if query.chars().count() < 3 {
            return Ok(None);
        }
        let escaped = format!("\"{}\"", query.replace('"', "\"\""));
        let mut stmt = match self.conn.prepare(
            "SELECT s.id, s.path, s.title, s.duration_ms, s.sample_rate, s.channels, s.peaks, s.added_at, s.collection_id, s.artist, s.album, CASE WHEN s.cover_data IS NOT NULL THEN 1 ELSE 0 END FROM sounds s JOIN sounds_fts f ON f.rowid = s.rowid WHERE sounds_fts MATCH ?1 ORDER BY s.added_at DESC",
        ) {
            Ok(stmt) => stmt,
            Err(_) => return Ok(None),
        };
        let rows = match stmt.query_map(params![escaped], sound_row) {
            Ok(rows) => rows,
            Err(_) => return Ok(None),
        };
        let mut sounds = Vec::new();
        for row in rows {
            match row {
                Ok(sound) => sounds.push(sound),
                Err(_) => return Ok(None),
            }
        }
        Ok(Some(sounds))
    }

    pub fn sound_count(&self) -> Result<i64, StorageError> {
        Ok(self
            .conn
            .query_row("SELECT COUNT(*) FROM sounds", [], |row| row.get(0))?)
    }
}

fn sound_row(row: &Row<'_>) -> Result<SoundRecord, rusqlite::Error> {
    Ok(SoundRecord {
        id: row.get(0)?,
        path: row.get(1)?,
        title: row.get(2)?,
        duration_ms: row.get(3)?,
        sample_rate: row.get(4)?,
        channels: row.get(5)?,
        peaks: serde_json::from_str(&row.get::<_, String>(6)?).unwrap_or_default(),
        added_at: row.get(7)?,
        collection_id: row.get(8)?,
        artist: row.get(9)?,
        album: row.get(10)?,
        has_cover: row.get(11)?,
    })
}

fn sound_from_row(
    row: (
        String,
        String,
        String,
        i64,
        u32,
        u16,
        String,
        i64,
        Option<String>,
        Option<String>,
        Option<String>,
        bool,
    ),
) -> Result<SoundRecord, StorageError> {
    Ok(SoundRecord {
        id: row.0,
        path: row.1,
        title: row.2,
        duration_ms: row.3,
        sample_rate: row.4,
        channels: row.5,
        peaks: serde_json::from_str(&row.6)?,
        added_at: row.7,
        collection_id: row.8,
        artist: row.9,
        album: row.10,
        has_cover: row.11,
    })
}

pub fn is_valid_theme(theme: &str) -> bool {
    VALID_THEMES.contains(&theme)
}

pub fn unix_seconds() -> i64 {
    now_unix_seconds()
}

fn now_unix_seconds() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory_store() -> SettingsStore {
        let conn = Connection::open_in_memory().expect("open in-memory database");
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        let store = SettingsStore { conn };
        store.migrate().expect("migrate");
        store
    }

    #[test]
    fn defaults_to_system_theme_and_full_volume() {
        let store = memory_store();
        assert_eq!(store.theme().expect("theme"), "system");
        assert_eq!(store.master_volume().expect("volume"), 1.0);
        assert!(!store.global_hotkeys_enabled().expect("hotkeys"));
    }

    #[test]
    fn persists_theme_and_volume() {
        let store = memory_store();
        store.set_theme("light").expect("set theme");
        store.set_master_volume(0.42).expect("set volume");
        store.set_global_hotkeys_enabled(true).expect("set hotkeys");
        assert_eq!(store.theme().expect("theme"), "light");
        assert!((store.master_volume().expect("volume") - 0.42).abs() < 0.001);
        assert!(store.global_hotkeys_enabled().expect("hotkeys"));
    }

    #[test]
    fn global_hotkeys_default_and_persist() {
        let store = memory_store();
        let defaults = store.global_hotkey_bindings().expect("defaults");
        assert_eq!(defaults.len(), 16);
        assert_eq!(defaults[0], "CommandOrControl+Alt+1");
        let mut next = defaults.clone();
        next[0] = "CommandOrControl+Alt+M".to_string();
        store
            .set_global_hotkey_bindings(&next)
            .expect("set bindings");
        assert_eq!(
            store.global_hotkey_bindings().expect("bindings")[0],
            "CommandOrControl+Alt+M"
        );
        let mut duplicate = next.clone();
        duplicate[1] = "CommandOrControl+Alt+M".to_string();
        assert!(store.set_global_hotkey_bindings(&duplicate).is_err());
    }

    #[test]
    fn app_capture_configs_persist_and_remove() {
        let store = memory_store();
        let config = AppCaptureConfig {
            process_name: "spotify.exe".to_string(),
            gain: 0.6,
            delay_ms: 120.0,
            route: "voice".to_string(),
        };
        store
            .save_app_capture_config(&config)
            .expect("save capture config");
        let saved = store.app_capture_configs().expect("configs");
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].process_name, "spotify.exe");
        store
            .remove_app_capture_config("SPOTIFY.EXE")
            .expect("remove capture config");
        assert!(store.app_capture_configs().expect("configs").is_empty());
    }

    #[test]
    fn rejects_unknown_theme() {
        let store = memory_store();
        let err = store
            .set_theme("neon")
            .expect_err("must reject unknown theme");
        assert!(matches!(err, StorageError::InvalidTheme(_)));
        assert!(is_valid_theme("system"));
        assert!(!is_valid_theme("neon"));
    }

    #[test]
    fn records_schema_version_and_sixteen_slots() {
        let store = memory_store();
        assert_eq!(store.schema_version().expect("schema"), SCHEMA_VERSION);
        let slots = store.slots().expect("slots");
        assert_eq!(slots.len(), SOUNDBOARD_SLOTS as usize);
        assert!(slots.iter().all(|slot| slot.sound.is_none()));
    }

    #[test]
    fn upgrades_v1_database_without_losing_settings() {
        let conn = Connection::open_in_memory().expect("open in-memory database");
        conn.execute_batch(
            r#"
            CREATE TABLE settings (
                key TEXT PRIMARY KEY NOT NULL,
                value TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            INSERT INTO settings (key, value, updated_at) VALUES ('theme', 'dark', 1);
            PRAGMA user_version = 1;
            "#,
        )
        .expect("create v1 schema");
        let store = SettingsStore { conn };
        store.migrate().expect("migrate v1 to v5");
        assert_eq!(store.theme().expect("theme"), "dark");
        assert_eq!(store.schema_version().expect("schema"), 5);
        assert_eq!(store.slots().expect("slots").len(), 16);
    }

    #[test]
    fn assigns_and_clears_sound() {
        let store = memory_store();
        let sound = SoundRecord {
            id: "sound-1".into(),
            path: "C:\\audio\\hello.wav".into(),
            title: "hello".into(),
            duration_ms: 1200,
            sample_rate: 48_000,
            channels: 2,
            peaks: vec![0.1, 0.8, 0.3],
            added_at: 1_792_000_000,
            collection_id: None,
            artist: None,
            album: None,
            has_cover: false,
        };
        store.add_sound(&sound).expect("add sound");
        store.assign_slot(0, &sound.id).expect("assign");
        let slots = store.slots().expect("slots");
        assert_eq!(slots[0].sound.as_ref().unwrap().title, "hello");
        assert_eq!(
            store
                .sound_at_slot(0)
                .expect("sound at slot")
                .expect("found")
                .title,
            "hello"
        );
        assert_eq!(store.sound_count().expect("count"), 1);
        store.clear_slot(0).expect("clear");
        assert!(store.slots().expect("slots")[0].sound.is_none());
        assert_eq!(store.sound_count().expect("count"), 1);
    }
    #[test]
    #[ignore = "manual 10k library benchmark"]
    fn benchmark_10k_library() {
        use std::time::Instant;
        let store = memory_store();
        let tx = store.conn.unchecked_transaction().expect("tx");
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO sounds (id, path, title, duration_ms, sample_rate, channels, peaks, added_at, collection_id) VALUES (?1, ?2, ?3, ?4, 48000, 2, '[]', ?5, NULL)",
                )
                .expect("prepare");
            for index in 0..10_000 {
                stmt.execute(params![
                    format!("scale-{index}"),
                    format!("C:\\audio\\scale-{index}.wav"),
                    format!("素材{index:05}"),
                    500 + index % 2000,
                    1_792_000_000 + index
                ])
                .expect("insert");
            }
        }
        tx.commit().expect("commit");

        let started = Instant::now();
        let sounds = store.all_sounds().expect("all sounds");
        let all_elapsed = started.elapsed();

        let started = Instant::now();
        let tags = store.tags_by_sound().expect("tags by sound");
        let tags_elapsed = started.elapsed();

        let started = Instant::now();
        let found = store
            .search_sounds("素材09999")
            .expect("fts")
            .expect("fts available");
        let search_elapsed = started.elapsed();

        eprintln!(
            "10k library: all={all_elapsed:?}, tags={tags_elapsed:?}, search={search_elapsed:?}"
        );
        assert_eq!(sounds.len(), 10_000);
        assert!(!found.is_empty());
        assert!(tags.is_empty());
    }

    #[test]
    fn relocates_sound_file_metadata() {
        let store = memory_store();
        let sound = SoundRecord {
            id: "relocate-1".into(),
            path: "C:\\audio\\old.wav".into(),
            title: "relocate".into(),
            duration_ms: 900,
            sample_rate: 44_100,
            channels: 1,
            peaks: vec![0.2],
            added_at: 1_792_000_000,
            collection_id: None,
            artist: None,
            album: None,
            has_cover: false,
        };
        store.add_sound(&sound).expect("add sound");
        store
            .update_sound_file(
                "relocate-1",
                "C:\\audio\\new.wav",
                1800,
                48_000,
                2,
                &[0.3, 0.9],
            )
            .expect("relocate");
        let updated = store
            .find_sound("relocate-1")
            .expect("find")
            .expect("sound");
        assert_eq!(updated.path, "C:\\audio\\new.wav");
        assert_eq!(updated.duration_ms, 1800);
        assert_eq!(updated.sample_rate, 48_000);
        assert_eq!(updated.channels, 2);
        assert_eq!(updated.peaks, vec![0.3, 0.9]);
    }

    #[test]
    fn batch_moves_and_removes_sounds() {
        let store = memory_store();
        for index in 0..2 {
            let sound = SoundRecord {
                id: format!("batch-{index}"),
                path: format!("C:\\audio\\batch-{index}.wav"),
                title: format!("batch {index}"),
                duration_ms: 500 + index,
                sample_rate: 48_000,
                channels: 2,
                peaks: vec![0.1],
                added_at: 1_792_000_000 + index,
                collection_id: None,
                artist: None,
                album: None,
                has_cover: false,
            };
            store.add_sound(&sound).expect("add sound");
        }
        let collection = store.create_collection("批量").expect("collection");
        store
            .move_sounds_to_collection(
                &["batch-0".to_string(), "batch-1".to_string()],
                Some(&collection),
            )
            .expect("batch move");
        assert_eq!(store.collections().expect("collections")[0].count, 2);
        store
            .remove_sounds(&["batch-0".to_string(), "batch-1".to_string()])
            .expect("batch remove");
        assert!(store.all_sounds().expect("sounds").is_empty());
        assert_eq!(store.sound_count().expect("count"), 0);
    }

    #[test]
    fn collections_tags_and_fts_roundtrip() {
        let store = memory_store();
        let sound = SoundRecord {
            id: "sound-fts".into(),
            path: "C:\\audio\\库测试.wav".into(),
            title: "库测试".into(),
            duration_ms: 900,
            sample_rate: 48_000,
            channels: 2,
            peaks: vec![0.2, 0.7],
            added_at: 1_792_000_100,
            collection_id: None,
            artist: None,
            album: None,
            has_cover: false,
        };
        store.add_sound(&sound).expect("add sound");
        let collection = store.create_collection("环境").expect("collection");
        store
            .set_sound_collection("sound-fts", Some(&collection))
            .expect("move to collection");
        assert_eq!(store.collections().expect("collections")[0].count, 1);
        let tags = store
            .set_sound_tags("sound-fts", &["雨".into(), "环境".into()])
            .expect("tags");
        assert_eq!(tags, vec!["环境".to_string(), "雨".to_string()]);
        assert_eq!(store.tags().expect("tag list")[0].count, 1);
        let found = store
            .search_sounds("库测试")
            .expect("fts query")
            .expect("fts available");
        assert_eq!(found.len(), 1);
        store
            .delete_collection(&collection)
            .expect("delete collection");
        assert!(store
            .find_sound("sound-fts")
            .expect("find sound")
            .expect("sound")
            .collection_id
            .is_none());
        let other = store
            .create_collection("环境")
            .expect("recreate collection");
        assert!(matches!(
            store.create_collection("环境"),
            Err(StorageError::DuplicateCollection)
        ));
        store.delete_collection(&other).expect("delete other");
        store.set_sound_tags("sound-fts", &[]).expect("clear tags");
        assert!(store.tags().expect("tags").is_empty());
    }
}
