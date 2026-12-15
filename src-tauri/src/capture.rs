use std::collections::VecDeque;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU8, Ordering};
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

struct TapState {
    ring: VecDeque<f32>,
    phase: f64,
}

pub struct SystemTap {
    state: Mutex<TapState>,
    rate: AtomicU32,
    channels: AtomicU32,
    correction_bits: AtomicU32,
}

impl SystemTap {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(TapState {
                ring: VecDeque::new(),
                phase: 0.0,
            }),
            correction_bits: AtomicU32::new(0.0f32.to_bits()),
            rate: AtomicU32::new(48_000),
            channels: AtomicU32::new(2),
        }
    }

    pub fn clear(&self) {
        if let Ok(mut state) = self.state.lock() {
            state.ring.clear();
            state.phase = 0.0;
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
        if let Ok(mut state) = self.state.lock() {
            if state.ring.len() + samples.len() > capacity {
                let drop = state.ring.len() + samples.len() - capacity;
                let drop = drop.min(state.ring.len());
                state.ring.drain(0..drop);
            }
            state.ring.extend(samples.iter().copied());
        }
    }

    #[allow(dead_code)]
    pub fn last_correction(&self) -> f32 {
        f32::from_bits(self.correction_bits.load(Ordering::Relaxed))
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
        let rate = self.rate.load(Ordering::Relaxed).max(1);
        let channels = self.channels.load(Ordering::Relaxed).max(1) as usize;
        let frames = output.len() / output_channels;
        if frames == 0 || output_rate == 0 {
            return false;
        }
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        let available = state.ring.len() / channels;
        // 50 ms target leaves headroom for a full 10–20 ms output block.
        let target_frames = (rate / 20).max(1) as usize;
        let base_step = rate as f64 / output_rate as f64;
        let base_required =
            (state.phase + base_step * (frames.saturating_sub(1)) as f64).ceil() as usize + 1;
        // Proportional buffer feedback: under target slows consumption, over target speeds it up.
        // Skip when there is no headroom; otherwise a small ring would starve itself.
        let correction = if available > base_required + 8 {
            let error = (available as f64 - target_frames as f64) / target_frames as f64;
            (error * 0.0005).clamp(-0.0005, 0.0005)
        } else {
            0.0
        };
        self.correction_bits
            .store((correction as f32).to_bits(), Ordering::Relaxed);
        let step = (base_step + correction).max(0.0001);
        let required = (state.phase + step * (frames.saturating_sub(1)) as f64).ceil() as usize + 1;
        if available < required {
            return false;
        }
        for frame in 0..frames {
            let position = state.phase;
            let index = position.floor() as usize;
            let previous = index.saturating_sub(1);
            let next = (index + 1).min(available.saturating_sub(1));
            let after = (index + 2).min(available.saturating_sub(1));
            let fraction = (position - index as f64) as f32;
            let base = index * channels;
            let previous_base = previous * channels;
            let next_base = next * channels;
            let after_base = after * channels;
            for channel in 0..output_channels {
                let tap_channel = channel.min(channels - 1);
                // 4-point Catmull-Rom interpolation; exact at integer positions.
                let p0 = state.ring[previous_base + tap_channel];
                let p1 = state.ring[base + tap_channel];
                let p2 = state.ring[next_base + tap_channel];
                let p3 = state.ring[after_base + tap_channel];
                let t = fraction;
                let t2 = t * t;
                let t3 = t2 * t;
                let sample = 0.5
                    * ((2.0 * p1)
                        + (-p0 + p2) * t
                        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3);
                output[frame * output_channels + channel] += sample * gain;
            }
            state.phase += step;
        }
        let consumed = state.phase.floor() as usize;
        if consumed > 0 {
            let drop = (consumed * channels).min(state.ring.len());
            state.ring.drain(0..drop);
            state.phase -= consumed as f64;
        }
        true
    }
}

pub static SYSTEM_TAP: LazyLock<SystemTap> = LazyLock::new(SystemTap::new);
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum AppBus {
    Main = 1,
    Voice = 2,
    Both = 3,
}

impl AppBus {
    pub fn from_name(name: &str) -> Self {
        if name.eq_ignore_ascii_case("main") {
            Self::Main
        } else if name.eq_ignore_ascii_case("both") {
            Self::Both
        } else {
            Self::Voice
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Main => "main",
            Self::Voice => "voice",
            Self::Both => "both",
        }
    }
}

struct AppTapEntry {
    tap: Arc<SystemTap>,
    bus: Arc<AtomicU8>,
}

static APP_TAPS: LazyLock<Mutex<Vec<AppTapEntry>>> = LazyLock::new(|| Mutex::new(Vec::new()));

pub fn register_app_tap(tap: Arc<SystemTap>, bus: Arc<AtomicU8>) {
    if let Ok(mut taps) = APP_TAPS.lock() {
        taps.push(AppTapEntry { tap, bus });
    }
}

pub fn unregister_app_tap(tap: &Arc<SystemTap>) {
    if let Ok(mut taps) = APP_TAPS.lock() {
        taps.retain(|entry| !Arc::ptr_eq(&entry.tap, tap));
    }
}

pub fn app_taps_for(bus: AppBus) -> Vec<Arc<SystemTap>> {
    APP_TAPS
        .lock()
        .map(|taps| {
            taps.iter()
                .filter(|entry| {
                    let route = entry.bus.load(Ordering::SeqCst);
                    route == bus as u8 || route == AppBus::Both as u8
                })
                .map(|entry| entry.tap.clone())
                .collect()
        })
        .unwrap_or_default()
}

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
        assert!(!tap.mix_into(&mut wrong, 48_000, 2, 1.0));
    }

    #[test]
    fn system_tap_adaptive_lock_is_bidirectional() {
        let under = SystemTap::new();
        under.push(&vec![0.0; 1_000], 48_000, 1);
        let mut output = vec![0.0; 960];
        assert!(under.mix_into(&mut output, 48_000, 2, 1.0));
        assert!(
            under.last_correction() < 0.0,
            "under={}",
            under.last_correction()
        );

        let over = SystemTap::new();
        over.push(&vec![0.0; 5_000], 48_000, 1);
        let mut output = vec![0.0; 960];
        assert!(over.mix_into(&mut output, 48_000, 2, 1.0));
        assert!(
            over.last_correction() > 0.0,
            "over={}",
            over.last_correction()
        );
    }

    #[test]
    fn system_tap_cubic_interpolates_fractional_positions() {
        let tap = SystemTap::new();
        tap.push(&[0.0, 1.0, 0.0, -1.0], 48_000, 1);
        let mut output = vec![0.0; 4];
        assert!(tap.mix_into(&mut output, 32_000, 2, 1.0));
        assert!(output[2] > 0.55 && output[2] < 0.70, "left={}", output[2]);
        assert!(output[3] > 0.55 && output[3] < 0.70, "right={}", output[3]);
    }

    #[test]
    fn system_tap_resamples_and_maps_channels() {
        let tap = SystemTap::new();
        // Four mono frames at 48 kHz; output two stereo frames at 24 kHz.
        tap.push(&[0.0, 0.5, 1.0, 0.5], 48_000, 1);
        let mut output = vec![0.0; 4];
        assert!(tap.mix_into(&mut output, 24_000, 2, 1.0));
        assert!((output[0] - 0.0).abs() < 0.001);
        assert!((output[1] - 0.0).abs() < 0.001);
        assert!((output[2] - 1.0).abs() < 0.001);
        assert!((output[3] - 1.0).abs() < 0.001);
    }

    #[test]
    fn loopback_smoke() {
        // GitHub-hosted Windows runners have no active audio endpoint; the real
        // loopback path is covered by the desktop smoke test.
        if std::env::var_os("CI").is_some() {
            return;
        }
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
