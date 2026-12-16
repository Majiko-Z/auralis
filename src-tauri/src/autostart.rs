const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const VALUE_NAME: &str = "Auralis";

fn run_reg(args: &[&str]) -> Result<std::process::Output, String> {
    std::process::Command::new("reg")
        .args(args)
        .output()
        .map_err(|error| format!("无法调用 Windows 注册表：{error}"))
}

pub fn is_enabled() -> bool {
    run_reg(&["query", RUN_KEY, "/v", VALUE_NAME])
        .map(|output| output.status.success())
        .unwrap_or(false)
}

pub fn set_enabled(enabled: bool) -> Result<(), String> {
    if enabled {
        let exe = std::env::current_exe()
            .map_err(|error| format!("无法读取 Auralis 程序路径：{error}"))?;
        let command = format!("\"{}\" --minimized", exe.display());
        let output = run_reg(&[
            "add", RUN_KEY, "/v", VALUE_NAME, "/t", "REG_SZ", "/d", &command, "/f",
        ])?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
        Ok(())
    } else {
        let output = run_reg(&["delete", RUN_KEY, "/v", VALUE_NAME, "/f"])?;
        // reg.exe returns 1 when the value is already absent; that is the
        // desired end state for a disable request.
        if !output.status.success() && output.status.code() != Some(1) {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
        Ok(())
    }
}
