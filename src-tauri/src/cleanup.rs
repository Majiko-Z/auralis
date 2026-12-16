use std::path::Path;

use serde_json::json;

use crate::paths::AppPaths;
use crate::state::InstallMeta;
use crate::storage::unix_seconds;

/// Handles the installer's pre-uninstall invocation:
///
/// `Auralis.exe --uninstall-cleanup`
///
/// The helper removes all app-owned state and the per-user autostart entry,
/// then leaves one small metadata file. It intentionally does not touch the
/// installation directory, audio devices, services, or user media files.
pub fn try_run_from_args() -> bool {
    let requested = std::env::args_os().any(|arg| arg == "--uninstall-cleanup");
    if !requested {
        return false;
    }
    run_cleanup();
    true
}

fn run_cleanup() {
    // The program is about to disappear; never leave a login entry pointing
    // at a missing executable.
    if let Err(error) = crate::autostart::set_enabled(false) {
        eprintln!("Auralis cleanup: cannot remove autostart entry: {error}");
    }
    let paths = AppPaths::resolve();
    let install_meta = read_install_meta(&paths.install_meta);
    let keep_data = read_keep_data(&paths.uninstall_pref);
    let failed = if keep_data {
        paths.clear_transient_state()
    } else {
        paths.clear_owned_state()
    };

    // Recreate the root only to hold the single retained metadata file.
    if let Err(error) = std::fs::create_dir_all(&paths.root) {
        eprintln!("Auralis cleanup: cannot create metadata directory: {error}");
    }

    let metadata = json!({
        "schemaVersion": 1,
        "product": "Auralis",
        "installId": install_meta.install_id,
        "version": env!("CARGO_PKG_VERSION"),
        "uninstalledAtUnix": unix_seconds(),
        "retained": if keep_data { "user-data" } else { "uninstall-meta.json" },
        "keptUserData": keep_data
    });

    match serde_json::to_vec_pretty(&metadata) {
        Ok(bytes) => {
            if let Err(error) = write_metadata(&paths.uninstall_meta, &bytes) {
                eprintln!("Auralis cleanup: cannot write uninstall metadata: {error}");
            }
        }
        Err(error) => eprintln!("Auralis cleanup: cannot serialize uninstall metadata: {error}"),
    }

    for path in failed {
        eprintln!(
            "Auralis cleanup: could not remove {} (it may be locked by a running app)",
            path.display()
        );
    }

    // The installer controls the final exit behavior. Cleanup failures are
    // logged but do not prevent the uninstaller from removing the program.
}

fn read_keep_data(path: &Path) -> bool {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|value| value.get("keepData").and_then(|flag| flag.as_bool()))
        .unwrap_or(false)
}

fn read_install_meta(path: &Path) -> InstallMeta {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<InstallMeta>(&raw).ok())
        .unwrap_or_default()
}

fn write_metadata(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let temp = path.with_extension("json.tmp");
    let result = std::fs::write(&temp, bytes).and_then(|_| std::fs::rename(&temp, path));
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result
}
