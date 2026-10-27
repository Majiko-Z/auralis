use std::collections::VecDeque;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, LazyLock, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde::Serialize;
use windows::Win32::Media::Audio::{
    eMultimedia, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
    MMDeviceEnumerator, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
    COINIT_MULTITHREADED,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackStatus {
    pub running: bool,
    pub available: bool,
    pub peak: f32,
    pub rms: f32,
    pub sample_rate: u32,
    pub channels: u16,
    pub error: Option<String>,
}

impl Default for LoopbackStatus {
    fn default() -> Self {
        Self {
            running: false,
            available: false,
            peak: 0.0,
            rms: 0.0,
            sample_rate: 48_000,
            channels: 2,
            error: None,
        }
    }
}

pub struct SystemTap {
    ring: Mutex<VecDeque<f32>>,
    rate: AtomicU32,
    channels: AtomicU32,
}

impl SystemTap {
    fn new() -> Self {
        Self {
            ring: Mutex::new(VecDeque::new()),
            rate: AtomicU32::new(48_000),
            channels: AtomicU32::new(2),
        }
    }

    pub fn clear(&self) {
        if let Ok(mut ring) = self.ring.lock() {
            ring.clear();
        }
    }

    pub fn push(&self, samples: &[f32], rate: u32, channels: u16) {
        if samples.is_empty() {
            return;
        }
        self.rate.store(rate, Ordering::Relaxed);
        self.channels.store(channels as u32, Ordering::Relaxed);
        let capacity = (rate as usize)
            .saturating_mul(channels as usize)
            .saturating_mul(2)
            .max(4096);
        if let Ok(mut ring) = self.ring.lock() {
            if ring.len() + samples.len() > capacity {
                let drop = ring.len() + samples.len() - capacity;
                let drop = drop.min(ring.len());
                ring.drain(0..drop);
            }
            ring.extend(samples.iter().copied());
        }
    }

    pub fn push_silence(&self, frames: usize, rate: u32, channels: u16) {
        let count = frames.saturating_mul(channels.max(1) as usize);
        if count == 0 {
            return;
        }
        self.push(&vec![0.0; count], rate, channels);
    }

    pub fn mix_into(
        &self,
        output: &mut [f32],
        output_rate: u32,
        output_channels: usize,
        gain: f32,
    ) -> bool {
        let rate = self.rate.load(Ordering::Relaxed);
        let channels = self.channels.load(Ordering::Relaxed) as usize;
        if rate != output_rate || channels == 0 || channels != output_channels {
            return false;
        }
        let frames = output.len() / output_channels;
        if frames == 0 {
            return false;
        }
        let Ok(mut ring) = self.ring.lock() else {
            return false;
        };
        if ring.len() < frames * channels {
            return false;
        }
        for frame in 0..frames {
            let base = frame * output_channels;
            for channel in 0..output_channels {
                if let Some(sample) = ring.pop_front() {
                    output[base + channel] += sample * gain;
                }
            }
        }
        true
    }
}

pub static SYSTEM_TAP: LazyLock<SystemTap> = LazyLock::new(SystemTap::new);

pub fn system_tap() -> &'static SystemTap {
    &SYSTEM_TAP
}

pub struct LoopbackCapture {
    running: Arc<AtomicBool>,
    status: Arc<Mutex<LoopbackStatus>>,
    handle: Option<JoinHandle<()>>,
}

impl LoopbackCapture {
    pub fn start() -> Result<Self, String> {
        let running = Arc::new(AtomicBool::new(true));
        let status = Arc::new(Mutex::new(LoopbackStatus::default()));
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();
        let thread_running = running.clone();
        let thread_status = status.clone();
        let handle = thread::spawn(move || {
            let initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
            let result = capture_loop(&thread_running, &thread_status, &ready_tx);
            if let Err(error) = &result {
                if let Ok(mut status) = thread_status.lock() {
                    status.running = false;
                    status.error = Some(error.clone());
                }
            }
            if initialized {
                unsafe { CoUninitialize() };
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
                Err("系统回环采集启动超时".to_string())
            }
        }
    }

    pub fn status(&self) -> LoopbackStatus {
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

impl Drop for LoopbackCapture {
    fn drop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn capture_loop(
    running: &AtomicBool,
    shared: &Mutex<LoopbackStatus>,
    ready: &mpsc::Sender<Result<(), String>>,
) -> Result<(), String> {
    let result = run_client(running, shared, ready);
    if let Ok(mut status) = shared.lock() {
        status.running = false;
    }
    result
}

fn run_client(
    running: &AtomicBool,
    shared: &Mutex<LoopbackStatus>,
    ready: &mpsc::Sender<Result<(), String>>,
) -> Result<(), String> {
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|error| format!("无法创建设备枚举器：{error}"))?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .map_err(|error| format!("无法读取默认输出设备：{error}"))?;
        let client: IAudioClient = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|error| format!("无法创建回环客户端：{error}"))?;
        let format_ptr = client
            .GetMixFormat()
            .map_err(|error| format!("无法读取混音格式：{error}"))?;
        let format = *format_ptr;
        let init = client.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK,
            10_000_000,
            0,
            format_ptr,
            None,
        );
        CoTaskMemFree(Some(format_ptr as *const c_void));
        init.map_err(|error| format!("无法初始化回环采集：{error}"))?;

        let capture: IAudioCaptureClient = client
            .GetService()
            .map_err(|error| format!("无法获取采集客户端：{error}"))?;
        client
            .Start()
            .map_err(|error| format!("无法启动回环采集：{error}"))?;

        let channels = format.nChannels.max(1);
        let sample_rate = format.nSamplesPerSec.max(1);
        let bits = format.wBitsPerSample;
        if let Ok(mut status) = shared.lock() {
            status.running = true;
            status.available = true;
            status.sample_rate = sample_rate;
            status.channels = channels;
            status.error = None;
        }
        let _ = ready.send(Ok(()));
        system_tap().clear();

        while running.load(Ordering::SeqCst) {
            let packet = match capture.GetNextPacketSize() {
                Ok(packet) => packet,
                Err(error) => return Err(format!("读取回环包失败：{error}")),
            };
            if packet == 0 {
                thread::sleep(Duration::from_millis(15));
                continue;
            }
            let mut data: *mut u8 = std::ptr::null_mut();
            let mut frames = 0u32;
            let mut flags = 0u32;
            if let Err(error) = capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None) {
                return Err(format!("读取回环缓冲区失败：{error}"));
            }
            let silent = flags & 0x2 != 0;
            let mut peak = 0.0f32;
            let mut sum = 0.0f64;
            let sample_count = frames as usize * channels as usize;
            if !silent && !data.is_null() && sample_count > 0 {
                match bits {
                    32 => {
                        let samples = std::slice::from_raw_parts(data as *const f32, sample_count);
                        for sample in samples {
                            let value = sample.abs();
                            peak = peak.max(value);
                            sum += (value as f64) * (value as f64);
                        }
                        system_tap().push(samples, sample_rate, channels);
                    }
                    16 => {
                        let samples = std::slice::from_raw_parts(data as *const i16, sample_count);
                        let converted: Vec<f32> = samples
                            .iter()
                            .map(|sample| *sample as f32 / 32768.0)
                            .collect();
                        for sample in &converted {
                            let value = sample.abs();
                            peak = peak.max(value);
                            sum += (value as f64) * (value as f64);
                        }
                        system_tap().push(&converted, sample_rate, channels);
                    }
                    _ => {}
                }
            } else if silent {
                system_tap().push_silence(frames as usize, sample_rate, channels);
            }
            let _ = capture.ReleaseBuffer(frames);
            let rms = if sample_count > 0 {
                (sum / sample_count as f64).sqrt() as f32
            } else {
                0.0
            };
            if let Ok(mut status) = shared.lock() {
                status.peak = peak.clamp(0.0, 1.0);
                status.rms = rms.clamp(0.0, 1.0);
            }
            thread::sleep(Duration::from_millis(10));
        }
        let _ = client.Stop();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn system_tap_mixes_matching_format() {
        let tap = SystemTap::new();
        tap.push(&[0.25, -0.25, 0.5, -0.5], 48_000, 2);
        let mut output = vec![0.0; 4];
        assert!(tap.mix_into(&mut output, 48_000, 2, 1.0));
        assert_eq!(output, vec![0.25, -0.25, 0.5, -0.5]);
        let mut wrong = vec![0.0; 2];
        assert!(!tap.mix_into(&mut wrong, 44_100, 2, 1.0));
    }

    #[test]
    fn loopback_smoke() {
        let capture = LoopbackCapture::start().expect("start loopback capture");
        std::thread::sleep(Duration::from_millis(400));
        let status = capture.status();
        eprintln!(
            "loopback: available={} running={} peak={} rms={} rate={} channels={}",
            status.available,
            status.running,
            status.peak,
            status.rms,
            status.sample_rate,
            status.channels
        );
        assert!(status.available);
        assert!(status.running);
        assert!(status.sample_rate > 0);
        drop(capture);
    }
}
