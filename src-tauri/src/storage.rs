use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};

const SCHEMA_VERSION: i64 = 1;
const VALID_THEMES: [&str; 3] = ["system", "light", "dark"];

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("database error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("database schema is newer ({found}) than this build supports ({supported})")]
    SchemaNewer { found: i64, supported: i64 },
    #[error("invalid theme value: {0}")]
    InvalidTheme(String),
    #[error("database I/O error: {0}")]
    Io(#[from] std::io::Error),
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
                PRAGMA user_version = 1;
                "#,
            )?;
        }

        Ok(())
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
        let now = unix_seconds();
        self.conn.execute(
            r#"
            INSERT INTO settings (key, value, updated_at)
            VALUES ('theme', ?1, ?2)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            "#,
            params![theme, now],
        )?;
        Ok(())
    }

    pub fn schema_version(&self) -> Result<i64, StorageError> {
        Ok(self
            .conn
            .pragma_query_value(None, "user_version", |row| row.get(0))?)
    }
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
        let store = SettingsStore { conn };
        store.migrate().expect("migrate");
        store
    }

    #[test]
    fn defaults_to_system_theme() {
        let store = memory_store();
        assert_eq!(store.theme().expect("theme"), "system");
    }

    #[test]
    fn persists_theme() {
        let store = memory_store();
        store.set_theme("light").expect("set theme");
        assert_eq!(store.theme().expect("theme"), "light");
        store.set_theme("dark").expect("set theme");
        assert_eq!(store.theme().expect("theme"), "dark");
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
    fn records_schema_version() {
        let store = memory_store();
        assert_eq!(store.schema_version().expect("schema"), SCHEMA_VERSION);
    }
}
