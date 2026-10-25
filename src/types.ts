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

