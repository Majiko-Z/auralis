# Changelog

All notable changes to Auralis are documented here.

The project follows [Semantic Versioning](https://semver.org/):
`MAJOR.MINOR.PATCH`. During the 0.x planning phase, minor versions may contain
scope changes; patch versions are reserved for fixes and compatibility work.

## [Unreleased]

## [0.49.0] - 2026-12-16

### Added

- Global cross-page playback queue; queue controls remain available after leaving the music library.
- Four configurable transport hotkeys: play/pause, next, previous, stop queue.
- MP3/FLAC metadata: title, artist, album and embedded cover art.
- Cover art display in the music-library inspector and metadata search.
- Background file watcher for indexed files; changed files are re-decoded automatically.
- Video audio-track import for MP4/M4V/MOV/MKV/WebM.
- English interface with a language selector in Settings.
- Automated English-text and axe accessibility audits.

### Fixed

- Raised low-contrast sidebar and utility text; added a unique navigation landmark label.
- Corrected the capture meter ARIA role and value attributes.
- Improved player state when the window starts hidden to the tray.

### Documentation

- Updated the built-in guide and detailed manual for metadata, video, queue persistence and English support.

### Added

- 音乐库“播放全部”：按当前搜索/筛选结果建立队列，支持上一首、暂停/继续、下一首、停止队列和连续播放。
- 设置 → 启动与后台：可选开机启动，登录后最小化到托盘；关闭窗口/Alt+F4 仍正常退出。
- 卸载清理会删除当前用户的 Auralis 启动项，避免遗留失效路径。

### Documentation

- Add a 29-page detailed Auralis user manual covering UI, playback, music library, global hotkeys, app A→B forwarding, troubleshooting and data/uninstall.
- Document the music-library queue and startup setting in both the built-in quick guide and the detailed manual.


## [0.47.0] - 2026-12-16

### Changed

- Renamed navigation to concrete tasks: 音效播放, 音乐库, 应用音频转发; removed the unused routing placeholder.
- Rewrote overview, onboarding and command-palette copy to describe concrete actions.
- 音效播放 now has a "播放到" output-device selector next to the transport controls.
- 应用音频转发 is its own tab and explains source A, CABLE, and target B.

### Added

- App-audio routing configs persist by process name with gain, delay and route.
- Saved captures restore at startup and are re-checked while the app runs.
- Storage commands for saved app-capture configs.


## [0.46.0] - 2026-12-16

### Added

- Per-slot global hotkeys with a recorder in Settings; defaults remain `Ctrl+Alt+slot`.
- Hotkey bindings persist in SQLite, reject duplicates, and re-register immediately after editing.
- System tray icon with Show Main Window / Quit while the window is minimized; global hotkeys keep running in the background. Closing the window or Alt+F4 exits normally.
- Beginner guide documents custom hotkeys and background behavior.


### License

- Adopt PolyForm Noncommercial License 1.0.0.
- Clarify that modified versions and derivative works may not be used commercially.


### Documentation

- Move the maintainer README to `docs/DEVELOPER.md`.
- Add a user-facing README with scenario-based usage, build instructions and GitHub Release download guidance.
- Add `.github/workflows/release.yml` and `docs/RELEASE.md` for tag-driven installer publishing.


## [0.45.1] - 2026-11-28

### Fixed

- Transport now adopts a voice started by global hotkeys or the command palette.


## [0.45.0] - 2026-11-28

### Added

- Soundboard transport: draggable progress, pause/resume, previous/next, stop current.
- Slot-order queue; optional continuous play.
- Pause/seek applied to both main and voice outputs.
- Removed the 5-minute duration cap; decoding now has a 512 MB memory cap.
- Beginner guide updated for transport controls.


## [0.44.0] - 2026-11-26

### Added

- Bundle the official VB-CABLE Driver Pack 46 AS IS, unmodified.
- Settings virtual-audio panel detects CABLE devices and launches the official setup with UAC.
- VB-Audio attribution, donationware notice and official page link.
- Official installer is extracted and run as a separate user-triggered step; it is not silently installed.
- Updated beginner guide for the bundled VB-CABLE flow.


## [0.43.0] - 2026-11-10

### Added

- Bundle the Chinese beginner guide PDF with MSI/NSIS installers.
- Topbar and Settings buttons open the guide with the system PDF viewer.
- `user_guide_path` command for deterministic resource verification.
- Desktop assertion checks the bundled PDF signature; install smoke checks the PDF lands in the install directory.


## [0.42.0] - 2026-10-31

### Added

- M5 diagnostics bundle export from Settings.
- JSON includes version/build, OS, capability gates, paths, install metadata, audio/voice state and last 32 KB of each log.
- Explicitly excludes audio content and media files; desktop assertion verifies the exported JSON.


## [0.41.0] - 2026-10-31

### Added

- M5 uninstall data choice: keep media library/settings or clear everything.
- `uninstall-preference.json` marker written immediately when the setting changes.
- Cleanup preserves data/meta/backups and removes cache/logs/WebView2 when keep-data is on.
- Settings install section exposes the switch and explains the behavior.


## [0.40.0] - 2026-10-30

### Added

- Announcer context feeding media-library and soundboard messages to aria-live.
- Playback announcement includes the sound title.
- Import/relocate/assign/remove messages are announced.


## [0.39.0] - 2026-10-29

### Added

- Screen-reader live region announcing page changes and command-palette open.
- 200% zoom audit now covers the command palette, aria-live status and aria-current navigation.
- Palette input focus assertion.


## [0.38.0] - 2026-10-29

### Added

- M4 200% zoom audit at 720x450 across six primary views.
- Accessible-name scan for buttons, links, inputs, selects and textareas.
- `npm run ui:zoom` with screenshot/report artifacts.


## [0.37.0] - 2026-10-29

### Added

- M4 global search in the Ctrl+K palette: pages, actions, library sounds, collections.
- Sound results include slot, duration, collection, missing state; Enter plays directly.
- Desktop assertion searches the imported library sound and captures the palette.


## [0.36.0] - 2026-10-29

### Changed

- Adaptive clock lock is now bidirectional: proportional buffer feedback slows consumption under the 50 ms target and speeds it up over target.
- Correction is applied only when there is headroom, so tiny startup buffers do not self-starve.
- Added underfill/overfill correction regression test.


## [0.35.0] - 2026-10-29

### Changed

- Resampling upgraded from linear to 4-point Catmull-Rom cubic interpolation.
- Overfill adaptive correction drains capture taps faster when the producer clock runs ahead.
- Dead application processes are removed from the capture list automatically.

### Tests

- Cubic fractional-position regression.
- Process-liveness self/invalid PID test; Rust suite is now 22 passed.


## [0.34.0] - 2026-10-29

### Added

- Per-application dual routing (main + voice) using two independent taps per app.
- Route selector supports main/voice/both; desktop assertion voice → main → both → voice.


## [0.33.0] - 2026-10-29

### Added

- Per-application route: main output or voice output, exclusive to avoid double-consuming a tap.
- Separate app-tap lists per output bus; each mixer consumes only its routed taps.
- App list route selector; desktop assertion for voice → main → voice.


## [0.32.0] - 2026-10-29

### Added

- Per-application mute, independent from system-source mute and app gain.
- App list mute toggle; desktop assertion for mute/unmute.


## [0.31.0] - 2026-10-27

### Changed

- Each application capture now owns an independent SystemTap instead of sharing one tap.
- Voice mixer mixes all registered app taps independently; app taps get their own resampling.
- System loopback and app captures can run simultaneously.


## [0.30.0] - 2026-10-27

### Added

- Per-application delay (0–500 ms) in addition to per-app gain.
- App capture list shows each app's gain and delay; desktop asserts 0/80 ms.


## [0.29.0] - 2026-10-27

### Added

- Multiple concurrent application loopback captures, each with an independent gain.
- App capture list with per-app frame/peak/state and stop controls; stop-all.
- Starting system loopback stops all app captures; starting app capture stops system loopback.
- Desktop assertion starts two app captures with different gains and stops all.


## [0.28.0] - 2026-10-27

### Added

- M3 application-level loopback via the `wasapi` crate on Windows 11 22H2+.
- App picker from real audio sessions, start/stop, peak and frame counters.
- App capture shares the system-audio tap and voice route; starting app capture stops the whole-system loopback.
- Real process-loopback smoke test and desktop app-capture assertion.


## [0.27.0] - 2026-10-27

### Added

- Independent delay for the system-audio source (0–500 ms), applied before mixing into the voice bus.
- Settings slider and desktop assertion for 120 ms source delay.


## [0.26.0] - 2026-10-27

### Added

- Independent mute for the system-audio source, persisted separately from its gain.
- Settings switch next to system gain; desktop assertions for mute/unmute.


## [0.25.0] - 2026-10-27

### Added

- Linear resampling for the system-audio tap when capture and voice-output rates differ.
- Channel mapping for mono/stereo/multichannel capture into the voice bus.
- Unit tests for 48 kHz → 24 kHz resampling and channel duplication.


## [0.24.0] - 2026-10-27

### Added

- Per-source system-audio gain for the loopback route, persisted and applied at the mixer.
- Feedback guard: system-audio routing is rejected when the voice device equals the Windows default output.
- Settings slider for system-audio gain; desktop assertions for 55% gain.


## [0.23.0] - 2026-10-27

### Added

- M4 focus trap for the command palette and onboarding dialogs; Tab/Shift+Tab stay inside and Escape closes.
- M4 "replay onboarding" action in Settings; resets the persisted first-run flag and reloads.
- M5 CycloneDX 1.5 SBOM generator covering npm and Cargo lockfiles.


## [0.22.0] - 2026-10-27

### Added

- M3 system-audio source route: loopback audio can be mixed into the voice output.
- Shared lock-free-ish system tap with format-matched mixing; unsupported formats stay silent instead of corrupting output.
- Settings switch "system audio → voice output"; enabling starts loopback capture and requires an explicit voice device to avoid feedback.
- Persisted system route; startup restarts loopback capture when the route is enabled.
- Unit test for the system tap and desktop assertions for route on/off.


## [0.21.0] - 2026-10-27

### Added

- M3 system loopback capture via WASAPI on the default render endpoint.
- Capture page with start/stop, peak/RMS meter, sample rate/channels and explicit "meter only, no routing yet" boundary.
- Real Windows loopback smoke test and desktop start/stop assertion.
- Application capture remains capability-gated and explicitly unimplemented.


## [0.20.0] - 2026-10-27

### Added

- M4 command palette: Ctrl+K, search, keyboard navigation, navigation/theme/stop actions.
- Command palette UI checks at all desktop sizes and a real desktop screenshot.


## [0.19.0] - 2026-10-26

### Added

- M4 first-run onboarding with three steps: import audio, choose output, learn hotkeys.
- Onboarding is persisted in SQLite; desktop QA dismisses it on a fresh data root.
- Onboarding can jump directly to the library or audio settings.


## [0.18.0] - 2026-10-26

### Added

- Voice-output delay compensation from 0–500 ms, persisted in SQLite.
- Mixer-level delay ring for the voice bus; main output remains undelayed.
- Settings delay slider and desktop assertion for the persisted delay.


## [0.17.0] - 2026-10-26

### Added

- M3 device occupancy: Windows Core Audio session enumeration for default render/capture endpoints.
- Device occupancy page with application names, PID, direction, session state, system-sounds marker, live refresh and privacy/boundary note.
- Sessions are filtered to exclude Auralis itself; metadata only, no audio content.
- Rust smoke test enumerates real Windows audio sessions.


## [0.16.0] - 2026-10-26

### Added

- Per-source route switch for the soundboard: send to voice output on/off while main output keeps playing.
- Voice route persisted in SQLite; soundboard hotkeys obey it.
- Virtual-microphone readiness card: when voice output targets a virtual device and a virtual input exists, Settings tells the user which microphone to select in Discord/games.
- Desktop QA covers toggling the soundboard route off/on.


## [0.15.0] - 2026-10-26

### Added

- M3 dual-output routing slice: a second audio engine sends the same sound mix to a selected voice-output device.
- Independent voice-output volume; main output volume remains separate.
- Settings voice-output enable switch, device selector and volume slider; persisted in SQLite.
- Voice output is cached/prewarmed alongside main output when enabled.
- Desktop QA enables a voice output on a second device, verifies both engines are available, then disables it.

### Changed

- Play/stop/stop-all/remove/relocate now apply to both outputs when voice output is enabled.


## [0.14.1] - 2026-10-26

### Fixed

- Settings no longer shows "未检测到输入设备/虚拟音频线" while device enumeration is still running; a loading state is shown instead.
- Settings subtitle now includes audio devices.


## [0.14.0] - 2026-10-26

### Added

- M3 device slice: output/input device inventory, explicit primary output selection, persisted in SQLite.
- Virtual audio device detection (VB-Audio/VoiceMeeter/loopback name heuristics) with a Settings guide.
- Settings audio panel with output selector, input list and virtual-cable status.
- Desktop QA checks device enumeration, selection/rebuild, reset to system default, and Settings rendering.

### Changed

- Audio engine accepts a preferred output device and falls back to the Windows default if it disappears.
- Device-change detection follows the selected output instead of always following the system default.


## [0.13.0] - 2026-10-26

### Added

- Duplicate-group resolution: keep one library entry, remove the other duplicate indexes and pad references without deleting any source file.
- Duplicate count and inline "保留此文件" action in the library inspector.
- Desktop QA covers resolving a 3-file duplicate group down to one retained entry.


## [0.12.0] - 2026-10-26

### Added

- SHA-256 content fingerprints stored in schema v4 for duplicate detection.
- `scan_duplicates` command; imports compute fingerprints automatically.
- Duplicate filter, duplicate count in library stats, and "重复" badges in list/table/card views.
- "扫描重复" action backfills fingerprints for older records.

### Changed

- Schema moves from v3 to v4; existing data migrates without losing sounds, collections or tags.


## [0.11.0] - 2026-10-26

### Added

- Library import progress with chunked imports (8 paths per request) and cancel support.
- Import progress strip with cancel; cancellation stops after the current chunk.
- Manual "检查文件" refresh and a 60-second automatic health refresh while the library is open.
- Frontend chunking unit tests.

### Changed

- Library import button compacts to an icon at narrow widths so the toolbar stays on one row.


## [0.10.0] - 2026-10-26

### Added

- Native file/folder drag-and-drop into the media library, with a monochrome drop overlay.
- Recursive directory import (depth-limited, 2,000-file cap) for the import command.
- Drop import keeps files as path references; no copies or mutations.
- Desktop QA covers importing a directory containing two audio files.

### Changed

- Import path limit raised from 64 files to 2,000 files after directory expansion.


## [0.9.0] - 2026-10-26

### Added

- Third library view: responsive card grid with waveform, title, duration, collection, first tag and pad badge.
- Card grid uses row-based windowing (responsive columns, fixed card row height) and shares batch selection with list/table.
- Missing-file relocation: choose a replacement file, re-decode duration/format/peaks, update the stored path while preserving collection, tags and pad assignment.
- Separate relocation file dialog and `relocate_sound` command.
- Desktop QA covers missing-file relocation and card-grid rendering.

### Changed

- `gridColumns` helper with unit tests.
- Relocation removes the stale in-memory audio cache before the next play.


## [0.8.0] - 2026-10-26

### Added

- Library list/table view switch; table columns for title, duration, format, collection, tags and pad.
- Windowed virtual rendering for the library list/table (fixed row height, overscan, scroll reset on filter/sort/view changes).
- `virtualRange`/`clampScrollTop` helpers with unit tests.
- Ignored 10k benchmark test; measured on this machine: all sounds 23.0 ms, bulk tags 0.13 ms, FTS lookup 0.51 ms.

### Changed

- Library tags are fetched in one grouped query per refresh instead of one query per sound (removes N+1 for 10k).
- Batch selection and keyboard row selection work in both list and table views.


## [0.7.0] - 2026-10-26

### Added

- Media-library multi-select with per-row checkboxes, select-all-visible and a batch action bar.
- Batch move to a collection, batch add tags (comma/space separated), and batch remove from the library without deleting source files.
- Library sort options: recently added, title A–Z, duration.
- Transactional storage operations for batch moves/removals; batch tag merging preserves existing tags.
- Desktop QA covers batch move/tag filtering, selected-row batch bar, and batch removal.


## [0.6.1] - 2026-10-26

### Fixed

- Removing the last occurrence of a tag now deletes the orphan tag instead of leaving a zero-count tag filter.
- Creating a collection with a case-insensitive duplicate name is rejected with an explicit error.


## [0.6.0] - 2026-10-26

### Added

- Media-library collections (create/filter/delete; deleting returns sounds to Unfiled) with schema v3 migration.
- Sound tags: add/remove tags in the inspector, tag filters with counts, persisted in SQLite.
- FTS5 trigram search over title/path, plus in-memory fallback for short queries or SQLite builds without FTS5.
- Collection and tag metadata on library items, and collection assignment from the inspector.
- Desktop QA covers collection creation, collection/tag assignment, FTS search, filtered counts, and cleanup.

### Changed

- SQLite schema moves from v2 to v3; existing v1/v2 data migrates without losing sounds, slots or settings.
- Library search now tries FTS5 for three-or-more-character queries and falls back to the prior memory filter.


## [0.5.0] - 2026-10-26

### Added

- M2 media-library vertical slice: all imported sounds, search by title/path, filters for assigned/unassigned/missing, detail inspector.
- Import-to-library without consuming a soundboard slot; assign an existing sound to any pad; remove from library without deleting the source file.
- `get_library`, `assign_sound_slot`, `remove_sound` commands and `added_at` metadata.
- Single-instance guard that focuses the existing window instead of allowing duplicate hotkey registrations/data writers.

### Changed

- Soundboard import remains auto-assign; library import uses `assignSlots: false`.
- New library route and responsive two-column layout.


## [0.4.0] - 2026-10-26

### Added

- Output-device supervisor: the audio thread retries/reopens the default WASAPI endpoint every 2 seconds, reacts to stream errors, and detects default-device/signature changes.
- `reconnect_audio` command and a "重新检测输出" action in the soundboard.
- Live `AudioInfo` inside `PlaybackState`, so the UI updates device availability/name without restarting.
- Desktop QA now exercises the reconnect/rebuild path and verifies a ready device afterward.

### Changed

- Audio playback now reports unavailable device changes instead of keeping a stale "ready" badge.
- The audio thread keeps the app alive with a retry loop when no output device is present; it recovers when one appears.


## [0.3.0] - 2026-10-26

### Added

- Persisted global hotkeys for all 16 pads (`Ctrl+Alt` + pad key), registered at the OS level with conflict detection and per-shortcut feedback.
- Background playback through the global hotkey path even when the Auralis window is not focused.
- `play_slot` command and global hotkey toggle persisted in SQLite.
- Desktop QA now sends a real OS-level `Ctrl+Alt+1` and verifies playback.

### Changed

- Global hotkey setting defaults off; enabling it reports registered/conflicting combinations instead of hiding failures.
- Version manifests now also validate `package-lock.json`.


## [0.2.0] - 2026-10-26

### Added

- M1 soundboard vertical slice: 16 persistent pads, native audio import, click and page-local keyboard triggering.
- Symphonia decoding for WAV, MP3, FLAC, OGG/Vorbis, M4A/AAC; files are referenced by path and never copied.
- Default cpal/WASAPI output with a non-blocking 32-voice mixer, master volume, soft-clipped output, and per-sound progress state.
- SQLite schema v2: `sounds` and `soundboard_slots`, with an automatic v1 upgrade path.
- Peak waveforms, duration, missing-file state, audio device status, and lazy decode/cache with short-effect prewarm.
- Desktop audio smoke check that imports a generated WAV, plays it through the real Tauri command bridge, and screenshots the filled board.

### Changed

- M1 navigation and overview now reflect a working local playback workspace.
- Settings shows the active output device and schema v2.


### Added

- Windows 10/11 compatibility and capability gate design.
- Core Audio device usage design.
- Black-and-white industrial print emblem.

## [0.1.0] - 2026-10-26

### Added

- Tauri 2 + React + TypeScript desktop foundation.
- Light (white background / black text) and dark (black background / white text) themes.
- SQLite-backed settings with schema version 1.
- Windows build detection and feature capability gates.
- MSI and NSIS bundling configuration.
- App-owned data directory and a single-file uninstall metadata policy.
- Version synchronization script and build metadata.
- M0 workspace UI with real system and installation information.
- Verified MSI and NSIS install/uninstall cycles with single-file cleanup retention.
