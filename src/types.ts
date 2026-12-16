export type ThemeMode = "system" | "light" | "dark";
export type ThemeName = "light" | "dark";

export interface OsInfo {
  product: string;
  displayVersion: string;
  build: number;
  architecture: string;
  supported: boolean;
  label: string;
}

export interface CapabilityGate {
  id: string;
  label: string;
  available: boolean;
  minimum: string;
  current: string;
  reason: string;
  alternative: string | null;
}

export interface AudioInfo {
  available: boolean;
  deviceName: string;
  sampleRate: number;
  channels: number;
  error: string | null;
}

export interface AudioDeviceInfo {
  name: string;
  isDefault: boolean;
  isVirtual: boolean;
}

export interface LoopbackStatus {
  running: boolean;
  available: boolean;
  peak: number;
  rms: number;
  sampleRate: number;
  channels: number;
  error: string | null;
}

export interface AppCaptureStatus {
  running: boolean;
  pid: number;
  peak: number;
  frames: number;
  gain: number;
  delayMs: number;
  muted: boolean;
  route: "main" | "voice" | "both" | string;
  error: string | null;
}

export interface AppCaptureConfig {
  processName: string;
  gain: number;
  delayMs: number;
  route: "main" | "voice" | "both" | string;
}

export interface AudioSessionInfo {
  direction: "output" | "input" | string;
  device: string;
  pid: number;
  processName: string;
  state: "active" | "inactive" | "expired" | "unknown" | string;
  systemSounds: boolean;
}

export interface AudioDevicesView {
  outputs: AudioDeviceInfo[];
  inputs: AudioDeviceInfo[];
}

export interface VoiceStatus {
  enabled: boolean;
  volume: number;
  device: string | null;
  delayMs: number;
  soundboardSend: boolean;
  systemRoute: boolean;
  systemVolume: number;
  systemMuted: boolean;
  systemDelayMs: number;
  audio: AudioInfo;
}

export interface SoundView {
  id: string;
  path: string;
  title: string;
  durationMs: number;
  sampleRate: number;
  channels: number;
  peaks: number[];
  missing: boolean;
  artist?: string | null;
  album?: string | null;
  hasCover?: boolean;
  addedAt: number;
}

export interface PadView {
  slot: number;
  sound: SoundView | null;
}

export interface SoundboardView {
  slots: PadView[];
  soundCount: number;
}

export interface ActiveVoice {
  soundId: string;
  positionSeconds: number;
  durationSeconds: number;
  paused: boolean;
}

export interface PlaybackState {
  audioAvailable: boolean;
  masterVolume: number;
  voices: ActiveVoice[];
  audio: AudioInfo;
}

export interface CollectionRecord {
  id: string;
  name: string;
  parentId: string | null;
  count: number;
}

export interface TagRecord {
  name: string;
  count: number;
}

export interface LibrarySoundView {
  sound: SoundView;
  assignedSlot: number | null;
  collectionId: string | null;
  tags: string[];
  duplicateGroup: string | null;
  duplicateCount: number;
}

export interface LibraryView {
  sounds: LibrarySoundView[];
  collections: CollectionRecord[];
  tags: TagRecord[];
  total: number;
  assigned: number;
  unassigned: number;
  missing: number;
  duplicateFiles: number;
  duplicateGroups: number;
}

export interface DuplicateScanResult {
  scanned: number;
  errors: string[];
  library: LibraryView;
}

export interface ImportResult {
  board: SoundboardView;
  imported: number;
  unassigned: number;
  errors: string[];
}

export interface InstallMeta {
  schemaVersion: number;
  installId: string;
  firstInstalledAtUnix: number;
  lastStartedAtUnix: number;
  lastVersion: string;
}

export interface PathsView {
  dataRoot: string;
  database: string;
  uninstallMeta: string;
}

export interface BootstrapPayload {
  runtime: "desktop" | "browser";
  appVersion: string;
  buildProfile: "debug" | "release" | "browser";
  os: OsInfo;
  capabilities: CapabilityGate[];
  theme: ThemeMode;
  paths: PathsView;
  installMeta: InstallMeta;
  schemaVersion: number | null;
  audio: AudioInfo;
  soundboard: SoundboardView;
  masterVolume: number;
  globalHotkeysEnabled: boolean;
  globalHotkeys: string[];
  globalTransportHotkeys: string[];
  voice: VoiceStatus;
  onboardingSeen: boolean;
  uninstallKeepData: boolean;
  autostart: boolean;
  startMinimized: boolean;
  storageReady: boolean;
  storageError: string | null;
  warnings: string[];
}

export type PageId =
  | "overview"
  | "soundboard"
  | "library"
  | "routing"
  | "device-usage"
  | "capture"
  | "settings";

