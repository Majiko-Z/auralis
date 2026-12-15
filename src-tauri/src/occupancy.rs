use serde::Serialize;
use sysinfo::{Pid, System};
use windows::core::Interface;
use windows::Win32::Foundation::S_OK;
use windows::Win32::Media::Audio::{
    eCapture, eMultimedia, eRender, AudioSessionState, AudioSessionStateActive,
    AudioSessionStateExpired, AudioSessionStateInactive, IAudioSessionControl2,
    IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};

pub fn process_name_for_pid(pid: u32) -> Option<String> {
    let processes = System::new_all();
    processes
        .process(Pid::from_u32(pid))
        .map(|process| process.name().to_string_lossy().into_owned())
        .filter(|name| !name.is_empty())
}

pub fn pid_for_process_name(name: &str) -> Option<u32> {
    let processes = System::new_all();
    processes.processes().iter().find_map(|(pid, process)| {
        let process_name = process.name().to_string_lossy();
        process_name
            .eq_ignore_ascii_case(name)
            .then(|| pid.as_u32())
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSessionInfo {
    pub direction: String,
    pub device: String,
    pub pid: u32,
    pub process_name: String,
    pub state: String,
    pub system_sounds: bool,
}

fn state_label(state: AudioSessionState) -> &'static str {
    if state == AudioSessionStateActive {
        "active"
    } else if state == AudioSessionStateInactive {
        "inactive"
    } else if state == AudioSessionStateExpired {
        "expired"
    } else {
        "unknown"
    }
}

pub fn audio_sessions() -> Result<Vec<AudioSessionInfo>, String> {
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|error| format!("无法创建音频设备枚举器：{error}"))?;
            let processes = System::new_all();
            let own_pid = std::process::id();
            let mut sessions = Vec::new();
            for (flow, direction, device_label) in [
                (eRender, "output", "默认输出设备"),
                (eCapture, "input", "默认输入设备"),
            ] {
                let Ok(device) = enumerator.GetDefaultAudioEndpoint(flow, eMultimedia) else {
                    continue;
                };
                let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else {
                    continue;
                };
                let Ok(session_enumerator) = manager.GetSessionEnumerator() else {
                    continue;
                };
                let Ok(count) = session_enumerator.GetCount() else {
                    continue;
                };
                for index in 0..count {
                    let Ok(control) = session_enumerator.GetSession(index) else {
                        continue;
                    };
                    let Ok(control2) = control.cast::<IAudioSessionControl2>() else {
                        continue;
                    };
                    let pid = control2.GetProcessId().unwrap_or(0);
                    if pid == own_pid {
                        continue;
                    }
                    let process_name = processes
                        .process(Pid::from_u32(pid))
                        .map(|process| process.name().to_string_lossy().into_owned())
                        .unwrap_or_else(|| "未知应用".to_string());
                    let state = control.GetState().unwrap_or(AudioSessionStateInactive);
                    sessions.push(AudioSessionInfo {
                        direction: direction.to_string(),
                        device: device_label.to_string(),
                        pid,
                        process_name,
                        state: state_label(state).to_string(),
                        system_sounds: control2.IsSystemSoundsSession() == S_OK,
                    });
                }
            }
            Ok(sessions)
        })();
        if initialized {
            CoUninitialize();
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audio_sessions_smoke() {
        let sessions = audio_sessions().expect("enumerate Windows audio sessions");
        eprintln!("audio sessions: {}", sessions.len());
        for session in sessions.iter().take(5) {
            eprintln!(
                "{} {} {} {}",
                session.direction, session.process_name, session.pid, session.state
            );
        }
    }
}
