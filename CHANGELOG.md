# Changelog

All notable changes to Auralis are documented here.

The project follows [Semantic Versioning](https://semver.org/):
`MAJOR.MINOR.PATCH`. During the 0.x planning phase, minor versions may contain
scope changes; patch versions are reserved for fixes and compatibility work.

## [Unreleased]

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
