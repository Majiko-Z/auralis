use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde::Serialize;
use wasapi::{initialize_mta, AudioClient, Direction, SampleType, StreamMode, WaveFormat};

use crate::capture::system_tap;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppCaptureStatus {
    pub running: bool,
    pub pid: u32,
    pub peak: f32,
    pub frames: u64,
    pub gain: f32,
    pub error: Option<String>,
}

impl Default for AppCaptureStatus {
    fn default() -> Self {
        Self {
            running: false,
            pid: 0,
            peak: 0.0,
            frames: 0,
            gain: 1.0,
            error: None,
        }
    }
}

pub struct ProcessCapture {
    running: Arc<AtomicBool>,
    status: Arc<Mutex<AppCaptureStatus>>,
    handle: Option<JoinHandle<()>>,
}

impl ProcessCapture {
    pub fn start(pid: u32, gain: f32) -> Result<Self, String> {
        let running = Arc::new(AtomicBool::new(true));
        let status = Arc::new(Mutex::new(AppCaptureStatus {
            pid,
            gain: gain.clamp(0.0, 1.0),
            ..Default::default()
        }));
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();
        let thread_running = running.clone();
        let thread_status = status.clone();
        let handle = thread::spawn(move || {
            if let Err(error) = run(pid, gain, &thread_running, &thread_status, &ready_tx) {
                if let Ok(mut status) = thread_status.lock() {
                    status.running = false;
                    status.error = Some(error);
                }
            }
        });
        match ready_rx.recv_timeout(Duration::from_secs(3)) {
            Ok(Ok(())) => Ok(Self {
                running,
                status,
                handle: Some(handle),
            }),
            Ok(Err(error)) => {
                running.store(false, Ordering::SeqCst);
                let _ = handle.join();
                Err(error)
            }
            Err(_) => {
                running.store(false, Ordering::SeqCst);
                Err("应用采集启动超时".to_string())
            }
        }
    }

    pub fn status(&self) -> AppCaptureStatus {
        self.status
            .lock()
            .map(|status| {
                let mut next = status.clone();
                next.running = next.running && self.running.load(Ordering::SeqCst);
                next
            })
            .unwrap_or_default()
    }
}

impl Drop for ProcessCapture {
    fn drop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn run(
    pid: u32,
    gain: f32,
    running: &AtomicBool,
    status: &Mutex<AppCaptureStatus>,
    ready: &mpsc::Sender<Result<(), String>>,
) -> Result<(), String> {
    initialize_mta()
        .ok()
        .map_err(|error| format!("COM MTA 初始化失败：{error}"))?;
    let mut client = AudioClient::new_application_loopback_client(pid, true)
        .map_err(|error| format!("应用回环客户端创建失败：{error}"))?;
    let format = WaveFormat::new(32, 32, &SampleType::Float, 48_000, 2, None);
    let mode = StreamMode::PollingShared {
        autoconvert: true,
        buffer_duration_hns: 200_000,
    };
    client
        .initialize_client(&format, &Direction::Capture, &mode)
        .map_err(|error| format!("应用回环初始化失败：{error}"))?;
    let capture = client
        .get_audiocaptureclient()
        .map_err(|error| format!("应用回环采集客户端失败：{error}"))?;
    client
        .start_stream()
        .map_err(|error| format!("应用回环启动失败：{error}"))?;
    if let Ok(mut status) = status.lock() {
        status.running = true;
        status.error = None;
    }
    let _ = ready.send(Ok(()));

    let mut buffer = vec![0u8; 48_000 * 2 * 4];
    while running.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(10));
        let Ok(Some(packet)) = capture.get_next_packet_size() else {
            continue;
        };
        if packet == 0 {
            continue;
        }
        let Ok((frames, _info)) = capture.read_from_device(&mut buffer) else {
            continue;
        };
        if frames == 0 {
            continue;
        }
        let samples = frames as usize * 2;
        let bytes = &buffer[..samples * 4];
        let mut peak = 0.0f32;
        let mut converted = Vec::with_capacity(samples);
        for chunk in bytes.chunks_exact(4) {
            let sample = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
            peak = peak.max(sample.abs());
            converted.push(sample * gain);
        }
        system_tap().push(&converted, 48_000, 2);
        if let Ok(mut status) = status.lock() {
            status.peak = peak.clamp(0.0, 1.0);
            status.frames += frames as u64;
        }
    }
    let _ = client.stop_stream();
    if let Ok(mut status) = status.lock() {
        status.running = false;
    }
    Ok(())
}

#[cfg(test)]
pub fn process_loopback_smoke(pid: u32) -> Result<(f32, u32), String> {
    initialize_mta()
        .ok()
        .map_err(|error| format!("COM MTA 初始化失败：{error}"))?;
    let mut client = AudioClient::new_application_loopback_client(pid, true)
        .map_err(|error| format!("进程回环客户端创建失败：{error}"))?;
    let format = WaveFormat::new(32, 32, &SampleType::Float, 48_000, 2, None);
    let mode = StreamMode::PollingShared {
        autoconvert: true,
        buffer_duration_hns: 200_000,
    };
    client
        .initialize_client(&format, &Direction::Capture, &mode)
        .map_err(|error| format!("进程回环初始化失败：{error}"))?;
    let capture = client
        .get_audiocaptureclient()
        .map_err(|error| format!("进程回环采集客户端失败：{error}"))?;
    client
        .start_stream()
        .map_err(|error| format!("进程回环启动失败：{error}"))?;

    let mut buffer = vec![0u8; 48_000 * 2 * 4];
    let mut peak = 0.0f32;
    let mut total_frames = 0u32;
    for _ in 0..40 {
        std::thread::sleep(Duration::from_millis(10));
        let Ok(Some(packet)) = capture.get_next_packet_size() else {
            continue;
        };
        if packet == 0 {
            continue;
        }
        let Ok((frames, _info)) = capture.read_from_device(&mut buffer) else {
            continue;
        };
        if frames == 0 {
            continue;
        }
        total_frames += frames;
        let samples = frames as usize * 2;
        let bytes = &buffer[..samples * 4];
        for chunk in bytes.chunks_exact(4) {
            let sample = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]).abs();
            peak = peak.max(sample);
        }
    }
    let _ = client.stop_stream();
    Ok((peak.clamp(0.0, 1.0), total_frames))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn process_loopback_works_for_self() {
        let (peak, frames) = process_loopback_smoke(std::process::id()).expect("process loopback");
        eprintln!("process loopback: frames={frames} peak={peak}");
        assert!(frames > 0);
    }
}
