use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::path::Path;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{SampleFormat, Stream, StreamConfig};
use serde::Serialize;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::{
    MetadataOptions, MetadataRevision, StandardTagKey, StandardVisualKey, Value,
};
use symphonia::core::probe::Hint;
use symphonia::default::{get_codecs, get_probe};

const MAX_VOICES: usize = 32;
const MAX_CACHED_SOUNDS: usize = 16;
const PEAK_BARS: usize = 48;
const MAX_DECODED_BYTES: usize = 512 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioInfo {
    pub available: bool,
    pub device_name: String,
    pub sample_rate: u32,
    pub channels: u16,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    pub name: String,
    pub is_default: bool,
    pub is_virtual: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevicesView {
    pub outputs: Vec<AudioDeviceInfo>,
    pub inputs: Vec<AudioDeviceInfo>,
}

#[derive(Debug, thiserror::Error)]
pub enum AudioError {
    #[error("不支持的音频文件：{0}")]
    Unsupported(String),
    #[error("无法读取音频文件：{0}")]
    Io(String),
    #[error("音频解码失败：{0}")]
    Decode(String),
    #[error("音频解码后超过 512 MB 内存上限")]
    TooLarge,
    #[error("音效尚未载入")]
    NotLoaded,
}

#[derive(Debug, Clone)]
pub struct SoundData {
    pub sample_rate: u32,
    pub channels: u16,
    pub frames: usize,
    pub samples: Arc<Vec<f32>>,
}

impl SoundData {
    pub fn duration_seconds(&self) -> f64 {
        if self.sample_rate == 0 {
            0.0
        } else {
            self.frames as f64 / self.sample_rate as f64
        }
    }
}

#[derive(Debug)]
pub struct DecodedSound {
    pub sound: SoundData,
    pub peaks: Vec<f32>,
    pub duration_ms: i64,
    pub metadata: AudioMetadata,
}

#[derive(Debug, Clone, Default)]
pub struct AudioMetadata {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub cover_mime: Option<String>,
    pub cover_data: Option<Vec<u8>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveVoice {
    pub sound_id: String,
    pub position_seconds: f64,
    pub duration_seconds: f64,
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub audio_available: bool,
    pub master_volume: f32,
    pub voices: Vec<ActiveVoice>,
    pub audio: AudioInfo,
}

struct Voice {
    sound_id: String,
    position: f64,
    gain: f32,
    paused: bool,
}

struct Mixer {
    sounds: HashMap<String, Arc<SoundData>>,
    voices: Vec<Voice>,
    master_volume: f32,
    output_rate: f64,
    output_channels: usize,
    delay_ms: f32,
    delay_ring: Vec<f32>,
    delay_cursor: usize,
    scratch: Vec<f32>,
    system_route: bool,
    system_gain: f32,
    system_delay_ms: f32,
    system_delay_ring: Vec<f32>,
    system_delay_cursor: usize,
    system_scratch: Vec<f32>,
    app_bus: u8,
}

impl Mixer {
    fn new(output_rate: u32, output_channels: u16, master_volume: f32) -> Self {
        Self {
            sounds: HashMap::new(),
            voices: Vec::new(),
            master_volume: master_volume.clamp(0.0, 1.0),
            output_rate: output_rate.max(1) as f64,
            output_channels: output_channels.max(1) as usize,
            delay_ms: 0.0,
            delay_ring: Vec::new(),
            delay_cursor: 0,
            scratch: Vec::new(),
            system_route: false,
            system_gain: 1.0,
            system_delay_ms: 0.0,
            system_delay_ring: Vec::new(),
            system_delay_cursor: 0,
            system_scratch: Vec::new(),
            app_bus: 1,
        }
    }

    fn configure_output(&mut self, output_rate: u32, output_channels: u16) {
        self.output_rate = output_rate.max(1) as f64;
        self.output_channels = output_channels.max(1) as usize;
        self.rebuild_delay();
        self.rebuild_system_delay();
    }

    fn set_delay_ms(&mut self, delay_ms: f32) {
        self.delay_ms = delay_ms.clamp(0.0, 500.0);
        self.rebuild_delay();
    }

    fn set_system_delay_ms(&mut self, delay_ms: f32) {
        self.system_delay_ms = delay_ms.clamp(0.0, 500.0);
        self.rebuild_system_delay();
    }

    fn rebuild_system_delay(&mut self) {
        let frames = ((self.output_rate * self.system_delay_ms as f64) / 1000.0).round() as usize;
        self.system_delay_ring = vec![0.0; frames * self.output_channels];
        self.system_delay_cursor = 0;
    }

    fn rebuild_delay(&mut self) {
        let frames = ((self.output_rate * self.delay_ms as f64) / 1000.0).round() as usize;
        self.delay_ring = vec![0.0; frames * self.output_channels];
        self.delay_cursor = 0;
    }

    fn insert_sound(&mut self, id: String, sound: SoundData) {
        self.sounds.insert(id, Arc::new(sound));
    }

    fn prune_cache(&mut self) {
        while self.sounds.len() > MAX_CACHED_SOUNDS {
            let victim = self
                .sounds
                .keys()
                .find(|id| !self.voices.iter().any(|voice| &voice.sound_id == *id))
                .cloned();
            match victim {
                Some(id) => {
                    self.sounds.remove(&id);
                }
                None => break,
            }
        }
    }

    fn play(&mut self, id: &str) -> Result<(), AudioError> {
        if !self.sounds.contains_key(id) {
            return Err(AudioError::NotLoaded);
        }
        if self.voices.len() >= MAX_VOICES {
            self.voices.remove(0);
        }
        self.voices.push(Voice {
            sound_id: id.to_string(),
            position: 0.0,
            gain: 1.0,
            paused: false,
        });
        self.prune_cache();
        Ok(())
    }

    fn stop(&mut self, id: &str) {
        self.voices.retain(|voice| voice.sound_id != id);
    }

    fn pause(&mut self, id: &str) {
        for voice in &mut self.voices {
            if voice.sound_id == id {
                voice.paused = true;
            }
        }
    }

    fn resume(&mut self, id: &str) {
        for voice in &mut self.voices {
            if voice.sound_id == id {
                voice.paused = false;
            }
        }
    }

    fn seek(&mut self, id: &str, seconds: f64) {
        let position = seconds.max(0.0);
        for voice in &mut self.voices {
            if voice.sound_id != id {
                continue;
            }
            let Some(sound) = self.sounds.get(id) else {
                continue;
            };
            let frames = (position * sound.sample_rate.max(1) as f64).min(sound.frames as f64);
            voice.position = frames;
        }
    }

    fn stop_all(&mut self) {
        self.voices.clear();
    }

    fn remove_sound(&mut self, id: &str) {
        self.voices.retain(|voice| voice.sound_id != id);
        self.sounds.remove(id);
    }

    fn render(&mut self, output: &mut [f32]) {
        if self.delay_ring.is_empty() {
            self.render_dry(output);
            return;
        }
        let mut scratch = std::mem::take(&mut self.scratch);
        scratch.resize(output.len(), 0.0);
        self.render_dry(&mut scratch);
        let ring_len = self.delay_ring.len();
        for (index, sample) in output.iter_mut().enumerate() {
            let delayed = self.delay_ring[self.delay_cursor];
            self.delay_ring[self.delay_cursor] = scratch[index];
            *sample = delayed;
            self.delay_cursor = (self.delay_cursor + 1) % ring_len;
        }
        self.scratch = scratch;
    }

    fn render_dry(&mut self, output: &mut [f32]) {
        output.fill(0.0);
        if self.voices.is_empty() && !self.system_route {
            return;
        }
        let frames = output.len() / self.output_channels;
        if frames == 0 {
            return;
        }

        for voice in &mut self.voices {
            if voice.paused {
                continue;
            }
            let Some(sound) = self.sounds.get(&voice.sound_id) else {
                continue;
            };
            if sound.frames == 0 || sound.channels == 0 {
                continue;
            }
            let step = sound.sample_rate.max(1) as f64 / self.output_rate;
            let sound_channels = sound.channels as usize;
            let gain = voice.gain * self.master_volume;
            let mut position = voice.position;

            for frame in 0..frames {
                if position >= sound.frames as f64 {
                    break;
                }
                let index = position.floor() as usize;
                let next = (index + 1).min(sound.frames.saturating_sub(1));
                let fraction = (position - index as f64) as f32;
                let base = index * sound_channels;
                let next_base = next * sound_channels;
                let left = sound.samples[base];
                let right = if sound_channels > 1 {
                    sound.samples[base + 1]
                } else {
                    left
                };
                let next_left = sound.samples[next_base];
                let next_right = if sound_channels > 1 {
                    sound.samples[next_base + 1]
                } else {
                    next_left
                };
                let left = left + (next_left - left) * fraction;
                let right = right + (next_right - right) * fraction;
                let out_base = frame * self.output_channels;
                if self.output_channels == 1 {
                    output[out_base] += (left + right) * 0.5 * gain;
                } else {
                    output[out_base] += left * gain;
                    output[out_base + 1] += right * gain;
                }
                position += step;
            }
            voice.position = position;
        }

        if self.system_route {
            let mut scratch = std::mem::take(&mut self.system_scratch);
            scratch.resize(output.len(), 0.0);
            scratch.fill(0.0);
            if crate::capture::system_tap().mix_into(
                &mut scratch,
                self.output_rate as u32,
                self.output_channels,
                self.system_gain,
            ) {
                if self.system_delay_ring.is_empty() {
                    for (out, sample) in output.iter_mut().zip(scratch.iter()) {
                        *out += *sample;
                    }
                } else {
                    let ring_len = self.system_delay_ring.len();
                    for (out, sample) in output.iter_mut().zip(scratch.iter()) {
                        let delayed = self.system_delay_ring[self.system_delay_cursor];
                        self.system_delay_ring[self.system_delay_cursor] = *sample;
                        *out += delayed;
                        self.system_delay_cursor = (self.system_delay_cursor + 1) % ring_len;
                    }
                }
            }
            self.system_scratch = scratch;
        }

        let bus = if self.app_bus == 1 {
            crate::capture::AppBus::Main
        } else {
            crate::capture::AppBus::Voice
        };
        for tap in crate::capture::app_taps_for(bus) {
            tap.mix_into(output, self.output_rate as u32, self.output_channels, 1.0);
        }

        for sample in output.iter_mut() {
            *sample = sample.clamp(-1.0, 1.0);
        }
        self.voices.retain(|voice| {
            self.sounds
                .get(&voice.sound_id)
                .is_some_and(|sound| voice.position < sound.frames as f64)
        });
    }
}

#[derive(Debug, Clone, Copy)]
enum AudioControl {
    Rebuild,
    Shutdown,
}

struct AudioInner {
    mixer: Arc<Mutex<Mixer>>,
    info: Arc<Mutex<AudioInfo>>,
    control: Option<Sender<AudioControl>>,
    preferred_device: Arc<Mutex<Option<String>>>,
}

impl Drop for AudioInner {
    fn drop(&mut self) {
        if let Some(control) = &self.control {
            let _ = control.send(AudioControl::Shutdown);
        }
    }
}

#[derive(Clone)]
pub struct AudioEngine {
    inner: Arc<AudioInner>,
}

impl AudioEngine {
    pub fn start(master_volume: f32, preferred_device: Option<String>) -> Self {
        Self::start_with_bus(master_volume, preferred_device, 1)
    }

    pub fn start_with_bus(
        master_volume: f32,
        preferred_device: Option<String>,
        app_bus: u8,
    ) -> Self {
        let mut mixer_value = Mixer::new(48_000, 2, master_volume);
        mixer_value.app_bus = app_bus;
        let mixer = Arc::new(Mutex::new(mixer_value));
        let info = Arc::new(Mutex::new(unavailable_info("正在检测输出设备")));
        let preferred = Arc::new(Mutex::new(preferred_device));
        let control = match Self::start_stream(mixer.clone(), info.clone(), preferred.clone()) {
            Ok(control) => Some(control),
            Err(error) => {
                set_info(&info, unavailable_info(&error));
                None
            }
        };
        Self {
            inner: Arc::new(AudioInner {
                mixer,
                info,
                control,
                preferred_device: preferred,
            }),
        }
    }

    fn start_stream(
        mixer: Arc<Mutex<Mixer>>,
        info_store: Arc<Mutex<AudioInfo>>,
        preferred: Arc<Mutex<Option<String>>>,
    ) -> Result<Sender<AudioControl>, String> {
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();
        let (control_tx, control_rx) = mpsc::channel::<AudioControl>();
        let thread_control = control_tx.clone();
        let thread_info = info_store.clone();
        let thread_preferred = preferred.clone();
        std::thread::Builder::new()
            .name("auralis-audio-output".to_string())
            .spawn(move || {
                let mut first = true;
                loop {
                    match build_output_stream(
                        mixer.clone(),
                        thread_control.clone(),
                        thread_preferred.clone(),
                    ) {
                        Ok((stream, info)) => {
                            set_info(&thread_info, info.clone());
                            if let Err(error) = stream.play() {
                                let message = format!("无法启动音频输出：{error}");
                                set_info(&thread_info, unavailable_info(&message));
                                if first {
                                    let _ = ready_tx.send(Err(message));
                                    first = false;
                                }
                                let _ = control_rx.recv_timeout(Duration::from_secs(2));
                                drop(stream);
                                continue;
                            }

                            if first {
                                let _ = ready_tx.send(Ok(()));
                                first = false;
                            }
                            let signature = output_signature(&info);
                            loop {
                                match control_rx.recv_timeout(Duration::from_secs(2)) {
                                    Ok(AudioControl::Shutdown) => return,
                                    Ok(AudioControl::Rebuild) => break,
                                    Err(RecvTimeoutError::Timeout) => {
                                        let preferred_name = thread_preferred
                                            .lock()
                                            .ok()
                                            .and_then(|device| device.clone());
                                        if selected_output_signature(preferred_name.as_deref())
                                            != Some(signature.clone())
                                        {
                                            break;
                                        }
                                    }
                                    Err(RecvTimeoutError::Disconnected) => return,
                                }
                            }
                            drop(stream);
                        }
                        Err(error) => {
                            set_info(&thread_info, unavailable_info(&error));
                            if first {
                                let _ = ready_tx.send(Err(error));
                                first = false;
                            }
                            match control_rx.recv_timeout(Duration::from_secs(2)) {
                                Ok(AudioControl::Shutdown) => return,
                                Err(RecvTimeoutError::Disconnected) => return,
                                _ => {}
                            }
                        }
                    }
                }
            })
            .map_err(|error| format!("无法创建音频线程：{error}"))?;

        match ready_rx.recv_timeout(Duration::from_secs(8)) {
            Ok(Ok(())) => {}
            Ok(Err(error)) => set_info(&info_store, unavailable_info(&error)),
            Err(error) => set_info(
                &info_store,
                unavailable_info(&format!("等待音频设备超时：{error}")),
            ),
        }
        Ok(control_tx)
    }

    pub fn info(&self) -> AudioInfo {
        self.inner
            .info
            .lock()
            .map(|info| info.clone())
            .unwrap_or_else(|_| unavailable_info("音频状态不可用"))
    }

    pub fn available(&self) -> bool {
        self.info().available
    }

    pub fn reconnect(&self) -> Result<(), String> {
        self.inner
            .control
            .as_ref()
            .ok_or_else(|| "音频线程不可用".to_string())?
            .send(AudioControl::Rebuild)
            .map_err(|_| "音频线程已停止".to_string())
    }

    pub fn set_output_device(&self, device: Option<String>) -> Result<(), String> {
        if let Ok(mut preferred) = self.inner.preferred_device.lock() {
            *preferred = device;
        }
        self.reconnect()
    }

    pub fn set_system_delay_ms(&self, delay_ms: f32) -> Result<(), String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.set_system_delay_ms(delay_ms);
        Ok(())
    }

    pub fn set_system_gain(&self, gain: f32) -> Result<(), String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.system_gain = gain.clamp(0.0, 1.0);
        Ok(())
    }

    pub fn set_system_route(&self, enabled: bool) -> Result<(), String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.system_route = enabled;
        Ok(())
    }

    pub fn set_delay_ms(&self, delay_ms: f32) -> Result<(), String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.set_delay_ms(delay_ms);
        Ok(())
    }

    pub fn cache_sound(&self, id: &str, sound: SoundData) -> Result<(), String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.insert_sound(id.to_string(), sound);
        Ok(())
    }

    pub fn play_sound(
        &self,
        id: &str,
        path: &Path,
        master_volume: f32,
    ) -> Result<PlaybackState, String> {
        let info = self.info();
        if !info.available {
            return Err(info
                .error
                .clone()
                .unwrap_or_else(|| "没有可用的音频输出设备".to_string()));
        }
        let cached = {
            let mixer = self
                .inner
                .mixer
                .lock()
                .map_err(|_| "音频混音器不可用".to_string())?;
            mixer.sounds.get(id).cloned()
        };
        if cached.is_none() {
            let decoded = decode_file(path).map_err(|error| error.to_string())?;
            let mut mixer = self
                .inner
                .mixer
                .lock()
                .map_err(|_| "音频混音器不可用".to_string())?;
            mixer.insert_sound(id.to_string(), decoded.sound);
        }
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.set_master_volume(master_volume);
        mixer.play(id).map_err(|error| error.to_string())?;
        Ok(mixer.snapshot(info))
    }

    pub fn stop_sound(&self, id: &str) -> Result<PlaybackState, String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.stop(id);
        Ok(mixer.snapshot(self.info()))
    }

    pub fn pause_sound(&self, id: &str) -> Result<PlaybackState, String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.pause(id);
        Ok(mixer.snapshot(self.info()))
    }

    pub fn resume_sound(&self, id: &str) -> Result<PlaybackState, String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.resume(id);
        Ok(mixer.snapshot(self.info()))
    }

    pub fn seek_sound(&self, id: &str, seconds: f64) -> Result<PlaybackState, String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.seek(id, seconds);
        Ok(mixer.snapshot(self.info()))
    }

    pub fn stop_all(&self) -> Result<PlaybackState, String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.stop_all();
        Ok(mixer.snapshot(self.info()))
    }

    pub fn set_master_volume(&self, volume: f32) -> Result<PlaybackState, String> {
        let mut mixer = self
            .inner
            .mixer
            .lock()
            .map_err(|_| "音频混音器不可用".to_string())?;
        mixer.set_master_volume(volume);
        Ok(mixer.snapshot(self.info()))
    }

    pub fn remove_sound(&self, id: &str) {
        if let Ok(mut mixer) = self.inner.mixer.lock() {
            mixer.remove_sound(id);
        }
    }

    pub fn state(&self) -> PlaybackState {
        let info = self.info();
        self.inner
            .mixer
            .lock()
            .map(|mixer| mixer.snapshot(info.clone()))
            .unwrap_or_else(|_| PlaybackState {
                audio_available: info.available,
                master_volume: 1.0,
                voices: Vec::new(),
                audio: info,
            })
    }
}

fn set_info(store: &Arc<Mutex<AudioInfo>>, info: AudioInfo) {
    if let Ok(mut guard) = store.lock() {
        *guard = info;
    }
}

fn unavailable_info(error: &str) -> AudioInfo {
    AudioInfo {
        available: false,
        device_name: "未找到可用输出设备".to_string(),
        sample_rate: 48_000,
        channels: 2,
        error: Some(error.to_string()),
    }
}

fn output_signature(info: &AudioInfo) -> String {
    format!(
        "{}|{}|{}",
        info.device_name, info.sample_rate, info.channels
    )
}

fn selected_output_signature(preferred: Option<&str>) -> Option<String> {
    let device = select_output_device(preferred)?;
    let name = device.name().ok()?;
    let config = device.default_output_config().ok()?;
    Some(format!(
        "{}|{}|{}",
        name,
        config.sample_rate().0,
        config.channels()
    ))
}

fn select_output_device(preferred: Option<&str>) -> Option<cpal::Device> {
    let host = cpal::default_host();
    if let Some(preferred) = preferred {
        if let Ok(devices) = host.output_devices() {
            for device in devices {
                if device.name().ok().as_deref() == Some(preferred) {
                    return Some(device);
                }
            }
        }
    }
    host.default_output_device()
}

fn is_virtual_audio_name(name: &str) -> bool {
    let name = name.to_lowercase();
    name.contains("cable")
        || name.contains("voicemeeter")
        || name.contains("virtual")
        || name.contains("vb-audio")
        || name.contains("loopback")
}

pub fn list_audio_devices() -> AudioDevicesView {
    let host = cpal::default_host();
    let default_name = host
        .default_output_device()
        .and_then(|device| device.name().ok());
    let mut outputs = Vec::new();
    let mut seen = HashSet::new();
    if let Ok(devices) = host.output_devices() {
        for device in devices {
            if let Ok(name) = device.name() {
                if seen.insert(name.clone()) {
                    outputs.push(AudioDeviceInfo {
                        is_default: default_name.as_deref() == Some(name.as_str()),
                        is_virtual: is_virtual_audio_name(&name),
                        name,
                    });
                }
            }
        }
    }
    let mut inputs = Vec::new();
    let mut seen = HashSet::new();
    if let Ok(devices) = host.input_devices() {
        for device in devices {
            if let Ok(name) = device.name() {
                if seen.insert(name.clone()) {
                    inputs.push(AudioDeviceInfo {
                        is_default: false,
                        is_virtual: is_virtual_audio_name(&name),
                        name,
                    });
                }
            }
        }
    }
    AudioDevicesView { outputs, inputs }
}

impl Mixer {
    fn set_master_volume(&mut self, volume: f32) {
        self.master_volume = volume.clamp(0.0, 1.0);
    }

    fn snapshot(&self, audio: AudioInfo) -> PlaybackState {
        PlaybackState {
            audio_available: audio.available,
            master_volume: self.master_volume,
            voices: self
                .voices
                .iter()
                .filter_map(|voice| {
                    self.sounds.get(&voice.sound_id).map(|sound| ActiveVoice {
                        sound_id: voice.sound_id.clone(),
                        position_seconds: voice.position / sound.sample_rate.max(1) as f64,
                        duration_seconds: sound.duration_seconds(),
                        paused: voice.paused,
                    })
                })
                .collect(),
            audio,
        }
    }
}

fn build_output_stream(
    mixer: Arc<Mutex<Mixer>>,
    control: Sender<AudioControl>,
    preferred: Arc<Mutex<Option<String>>>,
) -> Result<(Stream, AudioInfo), String> {
    let preferred_name = preferred.lock().ok().and_then(|device| device.clone());
    let device = select_output_device(preferred_name.as_deref())
        .ok_or_else(|| "Windows 没有可用的音频输出设备".to_string())?;
    let device_name = device.name().unwrap_or_else(|_| "默认输出设备".to_string());
    let supported = device
        .default_output_config()
        .map_err(|error| format!("无法读取默认输出格式：{error}"))?;
    let sample_format = supported.sample_format();
    let config: StreamConfig = supported.into();
    let output_rate = config.sample_rate.0;
    let output_channels = config.channels;
    if let Ok(mut guard) = mixer.lock() {
        guard.configure_output(output_rate, output_channels);
    }

    let error_mixer = mixer.clone();
    let error_control = control.clone();
    let err_fn = move |error| {
        if let Ok(mut guard) = error_mixer.lock() {
            guard.voices.clear();
        }
        eprintln!("Auralis audio output error: {error}");
        let _ = error_control.send(AudioControl::Rebuild);
    };

    let stream = match sample_format {
        SampleFormat::F32 => device.build_output_stream(
            &config,
            move |data: &mut [f32], _| {
                if let Ok(mut mixer) = mixer.try_lock() {
                    mixer.render(data);
                } else {
                    data.fill(0.0);
                }
            },
            err_fn,
            None,
        ),
        SampleFormat::I16 => {
            let mut scratch = Vec::<f32>::new();
            device.build_output_stream(
                &config,
                move |data: &mut [i16], _| {
                    scratch.resize(data.len(), 0.0);
                    if let Ok(mut mixer) = mixer.try_lock() {
                        mixer.render(&mut scratch);
                    } else {
                        scratch.fill(0.0);
                    }
                    for (out, sample) in data.iter_mut().zip(scratch.iter()) {
                        *out = (sample.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
                    }
                },
                err_fn,
                None,
            )
        }
        SampleFormat::U16 => {
            let mut scratch = Vec::<f32>::new();
            device.build_output_stream(
                &config,
                move |data: &mut [u16], _| {
                    scratch.resize(data.len(), 0.0);
                    if let Ok(mut mixer) = mixer.try_lock() {
                        mixer.render(&mut scratch);
                    } else {
                        scratch.fill(0.0);
                    }
                    for (out, sample) in data.iter_mut().zip(scratch.iter()) {
                        *out = ((sample.clamp(-1.0, 1.0) * 0.5 + 0.5) * u16::MAX as f32) as u16;
                    }
                },
                err_fn,
                None,
            )
        }
        other => return Err(format!("暂不支持输出采样格式：{other:?}")),
    }
    .map_err(|error| format!("无法创建音频输出流：{error}"))?;

    Ok((
        stream,
        AudioInfo {
            available: true,
            device_name,
            sample_rate: output_rate,
            channels: output_channels,
            error: None,
        },
    ))
}

pub fn decode_file(path: &Path) -> Result<DecodedSound, AudioError> {
    let file = File::open(path).map_err(|error| AudioError::Io(error.to_string()))?;
    let extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let mut hint = Hint::new();
    if !extension.is_empty() {
        hint.with_extension(&extension);
    }
    let source = MediaSourceStream::new(Box::new(file), Default::default());
    let mut probed = get_probe()
        .format(
            &hint,
            source,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|error| AudioError::Decode(error.to_string()))?;
    let probe_revision = {
        let mut metadata = probed.metadata.get();
        metadata
            .as_mut()
            .and_then(|metadata| metadata.skip_to_latest())
            .cloned()
    };
    let mut format = probed.format;
    let format_revision = format.metadata().skip_to_latest().cloned();
    let metadata = extract_metadata([format_revision, probe_revision]);
    let tracks = format.tracks();
    let track = tracks
        .iter()
        .find(|track| {
            track.codec_params.codec != symphonia::core::codecs::CODEC_TYPE_NULL
                && (track.codec_params.channels.is_some()
                    || track.codec_params.sample_rate.is_some())
        })
        .or_else(|| {
            tracks
                .iter()
                .find(|track| track.codec_params.codec != symphonia::core::codecs::CODEC_TYPE_NULL)
        })
        .ok_or_else(|| AudioError::Unsupported("文件没有可识别的音频轨道".to_string()))?;
    let track_id = track.id;
    let mut decoder = get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|error| AudioError::Decode(error.to_string()))?;

    let mut sample_buffer: Option<SampleBuffer<f32>> = None;
    let mut samples: Vec<f32> = Vec::new();
    let mut sample_rate = track.codec_params.sample_rate.unwrap_or(48_000);
    let mut source_channels = 2usize;
    let mut output_channels = 2usize;

    loop {
        let packet = match format.next_packet() {
            Ok(packet) => packet,
            Err(SymphoniaError::IoError(error))
                if error.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                return Err(AudioError::Decode("音频流在播放期间重置".to_string()));
            }
            Err(error) => return Err(AudioError::Decode(error.to_string())),
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(decoded) => decoded,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(SymphoniaError::IoError(error))
                if error.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(error) => return Err(AudioError::Decode(error.to_string())),
        };

        if sample_buffer.is_none() {
            let spec = *decoded.spec();
            sample_rate = spec.rate;
            source_channels = spec.channels.count().max(1);
            output_channels = source_channels.min(2);
            sample_buffer = Some(SampleBuffer::new(decoded.capacity() as u64, spec));
        }
        let buffer = sample_buffer.as_mut().expect("sample buffer initialized");
        buffer.copy_interleaved_ref(decoded);
        let decoded_samples = buffer.samples();
        if decoded_samples.is_empty() {
            continue;
        }
        if source_channels <= 2 {
            samples.extend_from_slice(decoded_samples);
        } else {
            for frame in decoded_samples.chunks(source_channels) {
                let left = frame.first().copied().unwrap_or(0.0);
                let right = frame.get(1).copied().unwrap_or(left);
                samples.push((left + right) * 0.5);
                samples.push((left + right) * 0.5);
            }
        }
        if samples.len().saturating_mul(4) > MAX_DECODED_BYTES {
            return Err(AudioError::TooLarge);
        }
    }

    if samples.is_empty() {
        return Err(AudioError::Decode("音频文件没有可播放的采样".to_string()));
    }
    if samples.len() % output_channels != 0 {
        samples.truncate(samples.len() - samples.len() % output_channels);
    }
    let frames = samples.len() / output_channels;
    let peaks = compute_peaks(&samples, output_channels, frames);
    let duration_ms = (frames as f64 / sample_rate.max(1) as f64 * 1000.0) as i64;
    Ok(DecodedSound {
        sound: SoundData {
            sample_rate,
            channels: output_channels as u16,
            frames,
            samples: Arc::new(samples),
        },
        peaks,
        duration_ms,
        metadata,
    })
}

fn extract_metadata(revisions: [Option<MetadataRevision>; 2]) -> AudioMetadata {
    let mut metadata = AudioMetadata::default();
    for revision in revisions.into_iter().flatten() {
        for tag in revision.tags() {
            let text = match &tag.value {
                Value::String(value) => value.trim(),
                _ => continue,
            };
            if text.is_empty() {
                continue;
            }
            let key = match tag.std_key {
                Some(StandardTagKey::TrackTitle) => "title",
                Some(StandardTagKey::Artist) => "artist",
                Some(StandardTagKey::Album) => "album",
                _ => match tag.key.to_ascii_lowercase().as_str() {
                    "title" => "title",
                    "artist" => "artist",
                    "album" => "album",
                    _ => continue,
                },
            };
            match key {
                "title" if metadata.title.is_none() => metadata.title = Some(text.to_string()),
                "artist" if metadata.artist.is_none() => metadata.artist = Some(text.to_string()),
                "album" if metadata.album.is_none() => metadata.album = Some(text.to_string()),
                _ => {}
            }
        }
        if metadata.cover_data.is_none() {
            let cover = revision
                .visuals()
                .iter()
                .find(|visual| visual.usage == Some(StandardVisualKey::FrontCover))
                .or_else(|| revision.visuals().first());
            if let Some(visual) = cover {
                const MAX_COVER_BYTES: usize = 4 * 1024 * 1024;
                if !visual.data.is_empty() && visual.data.len() <= MAX_COVER_BYTES {
                    metadata.cover_mime = Some(if visual.media_type.trim().is_empty() {
                        "image/jpeg".to_string()
                    } else {
                        visual.media_type.clone()
                    });
                    metadata.cover_data = Some(visual.data.to_vec());
                }
            }
        }
    }
    metadata
}

fn compute_peaks(samples: &[f32], channels: usize, frames: usize) -> Vec<f32> {
    if frames == 0 {
        return vec![0.0; PEAK_BARS];
    }
    let bars = PEAK_BARS.min(frames.max(1));
    let bucket = (frames as f64 / bars as f64).ceil() as usize;
    let mut peaks = Vec::with_capacity(bars);
    for bar in 0..bars {
        let start = bar * bucket;
        if start >= frames {
            break;
        }
        let end = ((bar + 1) * bucket).min(frames);
        let mut peak = 0.0_f32;
        for frame in start..end {
            let base = frame * channels;
            let left = samples[base].abs();
            let right = if channels > 1 {
                samples[base + 1].abs()
            } else {
                left
            };
            peak = peak.max(left.max(right));
        }
        peaks.push(peak.clamp(0.0, 1.0));
    }
    peaks
}

pub fn supported_extension(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase()
            .as_str(),
        "wav"
            | "mp3"
            | "flac"
            | "ogg"
            | "oga"
            | "m4a"
            | "aac"
            | "mp4"
            | "m4v"
            | "mov"
            | "mkv"
            | "webm"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn write_test_wav(path: &Path, sample_rate: u32, channels: u16, frames: usize) {
        let bytes_per_sample = 2u32;
        let block_align = channels as u32 * bytes_per_sample;
        let data_size = frames as u32 * block_align;
        let mut file = File::create(path).expect("create wav");
        file.write_all(b"RIFF").unwrap();
        file.write_all(&(36 + data_size).to_le_bytes()).unwrap();
        file.write_all(b"WAVE").unwrap();
        file.write_all(b"fmt ").unwrap();
        file.write_all(&16u32.to_le_bytes()).unwrap();
        file.write_all(&1u16.to_le_bytes()).unwrap();
        file.write_all(&channels.to_le_bytes()).unwrap();
        file.write_all(&sample_rate.to_le_bytes()).unwrap();
        file.write_all(&(sample_rate * block_align).to_le_bytes())
            .unwrap();
        file.write_all(&(block_align as u16).to_le_bytes()).unwrap();
        file.write_all(&16u16.to_le_bytes()).unwrap();
        file.write_all(b"data").unwrap();
        file.write_all(&data_size.to_le_bytes()).unwrap();
        for frame in 0..frames {
            let value = ((frame as f64 / sample_rate as f64 * 440.0 * std::f64::consts::TAU).sin()
                * 12000.0) as i16;
            for _ in 0..channels {
                file.write_all(&value.to_le_bytes()).unwrap();
            }
        }
        file.sync_all().unwrap();
    }

    #[test]
    fn decodes_wav_to_stereo_f32() {
        let path = std::env::temp_dir().join(format!(
            "auralis-audio-test-{}-{}.wav",
            std::process::id(),
            uuid::Uuid::new_v4()
        ));
        write_test_wav(&path, 48_000, 2, 4_800);
        let decoded = decode_file(&path).expect("decode");
        let _ = std::fs::remove_file(&path);
        assert_eq!(decoded.sound.sample_rate, 48_000);
        assert_eq!(decoded.sound.channels, 2);
        assert_eq!(decoded.sound.frames, 4_800);
        assert!((decoded.duration_ms - 100).abs() <= 2);
        assert_eq!(decoded.peaks.len(), 48);
        assert!(decoded.peaks.iter().any(|peak| *peak > 0.1));
    }

    fn fixture_path(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!(
            "auralis-fixture-{}-{}-{}",
            std::process::id(),
            name,
            uuid::Uuid::new_v4()
        ));
        std::fs::write(&path, bytes).expect("write fixture");
        path
    }

    #[test]
    fn decodes_mp3_metadata_and_cover() {
        let path = fixture_path("tagged.mp3", include_bytes!("../tests/fixtures/tagged.mp3"));
        let decoded = decode_file(&path).expect("decode mp3");
        let _ = std::fs::remove_file(&path);
        assert_eq!(decoded.metadata.title.as_deref(), Some("Mp3 Title"));
        assert_eq!(decoded.metadata.artist.as_deref(), Some("Mp3 Artist"));
        assert_eq!(decoded.metadata.album.as_deref(), Some("Mp3 Album"));
        assert!(decoded.metadata.cover_data.is_some());
        assert_eq!(decoded.sound.sample_rate, 44_100);
    }

    #[test]
    fn decodes_flac_metadata_and_cover() {
        let path = fixture_path(
            "tagged.flac",
            include_bytes!("../tests/fixtures/tagged.flac"),
        );
        let decoded = decode_file(&path).expect("decode flac");
        let _ = std::fs::remove_file(&path);
        assert_eq!(decoded.metadata.title.as_deref(), Some("Flac Title"));
        assert_eq!(decoded.metadata.artist.as_deref(), Some("Flac Artist"));
        assert_eq!(decoded.metadata.album.as_deref(), Some("Flac Album"));
        assert!(decoded.metadata.cover_data.is_some());
    }

    #[test]
    fn decodes_audio_from_mp4_video() {
        let path = fixture_path("video.mp4", include_bytes!("../tests/fixtures/video.mp4"));
        let decoded = decode_file(&path).expect("decode video audio");
        let _ = std::fs::remove_file(&path);
        assert_eq!(decoded.metadata.title.as_deref(), Some("Mp4 Title"));
        assert!(decoded.duration_ms >= 900);
        assert!(decoded.sound.frames > 0);
        assert!(supported_extension(std::path::Path::new("clip.MP4")));
    }

    #[test]
    fn extracts_tags_and_front_cover() {
        use symphonia::core::meta::{MetadataBuilder, Tag, Visual};

        let mut builder = MetadataBuilder::new();
        builder.add_tag(Tag::new(
            Some(StandardTagKey::TrackTitle),
            "TITLE",
            Value::String("Auralis Theme".into()),
        ));
        builder.add_tag(Tag::new(
            Some(StandardTagKey::Artist),
            "ARTIST",
            Value::String("Auralis".into()),
        ));
        builder.add_tag(Tag::new(
            Some(StandardTagKey::Album),
            "ALBUM",
            Value::String("Local Sessions".into()),
        ));
        builder.add_visual(Visual {
            media_type: "image/png".into(),
            dimensions: None,
            bits_per_pixel: None,
            color_mode: None,
            usage: Some(StandardVisualKey::FrontCover),
            tags: Vec::new(),
            data: vec![1, 2, 3, 4].into_boxed_slice(),
        });
        let metadata = extract_metadata([Some(builder.metadata()), None]);
        assert_eq!(metadata.title.as_deref(), Some("Auralis Theme"));
        assert_eq!(metadata.artist.as_deref(), Some("Auralis"));
        assert_eq!(metadata.album.as_deref(), Some("Local Sessions"));
        assert_eq!(metadata.cover_mime.as_deref(), Some("image/png"));
        assert_eq!(metadata.cover_data.as_deref(), Some(&[1, 2, 3, 4][..]));
    }

    #[test]
    fn decodes_audio_longer_than_five_minutes() {
        let path = std::env::temp_dir().join(format!(
            "auralis-long-audio-test-{}-{}.wav",
            std::process::id(),
            uuid::Uuid::new_v4()
        ));
        // 8 kHz mono keeps the fixture small while exceeding the old 5 minute cap.
        write_test_wav(&path, 8_000, 1, 8_000 * 360);
        let decoded = decode_file(&path).expect("decode long audio");
        let _ = std::fs::remove_file(&path);
        assert!(decoded.duration_ms >= 359_000);
        assert_eq!(decoded.sound.sample_rate, 8_000);
    }

    #[test]
    fn mixer_renders_and_finishes_a_voice() {
        let frames = 480usize;
        let mut samples = Vec::with_capacity(frames * 2);
        for frame in 0..frames {
            let value = if frame % 2 == 0 { 0.25 } else { -0.25 };
            samples.push(value);
            samples.push(value);
        }
        let sound = SoundData {
            sample_rate: 48_000,
            channels: 2,
            frames,
            samples: Arc::new(samples),
        };
        let mut mixer = Mixer::new(48_000, 2, 1.0);
        mixer.insert_sound("test".to_string(), sound);
        mixer.play("test").expect("play");
        let mut output = vec![0.0f32; frames * 2];
        mixer.render(&mut output);
        assert!(output.iter().any(|sample| sample.abs() > 0.1));
        assert!(mixer.snapshot(unavailable_info("test")).voices.is_empty());
    }

    #[test]
    fn peaks_are_bounded() {
        let samples = vec![0.0, 0.5, -1.0, 0.25, 0.0, 0.0, 0.0, 0.0];
        let peaks = compute_peaks(&samples, 2, 4);
        assert!(peaks.iter().all(|peak| (0.0..=1.0).contains(peak)));
        assert!(peaks.iter().any(|peak| *peak >= 0.99));
    }
}
