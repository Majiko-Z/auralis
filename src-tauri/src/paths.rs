use std::path::{Path, PathBuf};

/// Central, predictable locations for all Auralis-owned files.
///
/// Everything the app writes during normal operation lives below `root`.
/// Uninstall cleanup removes the whole tree and recreates a single metadata
/// file at `uninstall_meta`, so reinstalling never inherits stale state.
#[derive(Debug, Clone)]
pub struct AppPaths {
    pub root: PathBuf,
    pub data_dir: PathBuf,
    pub meta_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub log_dir: PathBuf,
    pub backup_dir: PathBuf,
    pub webview2_dir: PathBuf,
    pub db_path: PathBuf,
    pub install_meta: PathBuf,
    pub uninstall_meta: PathBuf,
    pub uninstall_pref: PathBuf,
    pub identifier_dirs: Vec<PathBuf>,
}

impl AppPaths {
    pub fn resolve() -> Self {
        let local_app_data = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("APPDATA").map(PathBuf::from))
            .unwrap_or_else(std::env::temp_dir);
        let roaming_app_data = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| local_app_data.clone());

        let root = local_app_data.join("Auralis");
        let data_dir = root.join("data");
        let meta_dir = root.join("meta");
        let cache_dir = root.join("cache");
        let log_dir = root.join("logs");
        let backup_dir = root.join("backups");
        let webview2_dir = root.join("webview2");

        Self {
            db_path: data_dir.join("auralis.db"),
            install_meta: meta_dir.join("install.json"),
            uninstall_meta: root.join("uninstall-meta.json"),
            uninstall_pref: root.join("uninstall-preference.json"),
            identifier_dirs: vec![
                local_app_data.join("com.auralis.desktop"),
                roaming_app_data.join("com.auralis.desktop"),
            ],
            root,
            data_dir,
            meta_dir,
            cache_dir,
            log_dir,
            backup_dir,
            webview2_dir,
        }
    }

    pub fn ensure_dirs(&self) -> std::io::Result<()> {
        for path in [
            &self.root,
            &self.data_dir,
            &self.meta_dir,
            &self.cache_dir,
            &self.log_dir,
            &self.backup_dir,
            &self.webview2_dir,
        ] {
            std::fs::create_dir_all(path)?;
        }
        Ok(())
    }

    /// Remove app-owned state while preserving the parent directory.
    /// Returns the paths that could not be removed.
    pub fn clear_owned_state(&self) -> Vec<PathBuf> {
        let mut failed = Vec::new();

        if let Ok(entries) = std::fs::read_dir(&self.root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path == self.uninstall_meta {
                    continue;
                }
                remove_with_retry(&path, &mut failed);
            }
        }

        for path in &self.identifier_dirs {
            if path.exists() {
                remove_with_retry(path, &mut failed);
            }
        }

        failed
    }

    pub fn clear_transient_state(&self) -> Vec<PathBuf> {
        let mut failed = Vec::new();
        for path in [&self.cache_dir, &self.log_dir, &self.webview2_dir] {
            if path.exists() {
                remove_with_retry(path, &mut failed);
            }
        }
        for path in &self.identifier_dirs {
            if path.exists() {
                remove_with_retry(path, &mut failed);
            }
        }
        failed
    }

    pub fn display_root(&self) -> String {
        path_for_display(&self.root)
    }

    pub fn display_db(&self) -> String {
        path_for_display(&self.db_path)
    }

    pub fn display_uninstall_meta(&self) -> String {
        path_for_display(&self.uninstall_meta)
    }
}

fn remove_with_retry(path: &Path, failed: &mut Vec<PathBuf>) {
    for attempt in 0..3 {
        let result = if path.is_dir() {
            std::fs::remove_dir_all(path)
        } else {
            std::fs::remove_file(path)
        };
        match result {
            Ok(()) => return,
            Err(_) if attempt < 2 => std::thread::sleep(std::time::Duration::from_millis(120)),
            Err(_) => {
                if path.exists() {
                    failed.push(path.to_path_buf());
                }
                return;
            }
        }
    }
}

fn path_for_display(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}
