#!/usr/bin/env node
/**
 * Synchronize the single source of truth for the application version:
 * package.json -> src-tauri/tauri.conf.json -> src-tauri/Cargo.toml.
 *
 * Usage:
 *   npm run version:set -- 0.1.1
 *   npm run version:set -- patch|minor|major
 *   npm run version:check
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packagePath = path.join(root, "package.json");
const tauriPath = path.join(root, "src-tauri", "tauri.conf.json");
const cargoPath = path.join(root, "src-tauri", "Cargo.toml");
const lockPath = path.join(root, "package-lock.json");

const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function currentVersion() {
  return readJson(packagePath).version;
}

function bump(version, kind) {
  const [major, minor, patch] = version.split("-")[0].split(".").map(Number);
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function desiredVersion(argv) {
  const input = argv[2];
  if (!input) {
    console.error("Usage: npm run version:set -- <semver|patch|minor|major>");
    process.exit(1);
  }
  if (["patch", "minor", "major"].includes(input)) {
    return bump(currentVersion(), input);
  }
  if (!semver.test(input)) {
    console.error(`Invalid semantic version: ${input}`);
    process.exit(1);
  }
  return input;
}

function updatePackage(version) {
  const data = readJson(packagePath);
  data.version = version;
  writeFileSync(packagePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function updateTauri(version) {
  const data = readJson(tauriPath);
  data.version = version;
  writeFileSync(tauriPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function updatePackageLock(version) {
  if (!existsSync(lockPath)) return;
  const data = readJson(lockPath);
  data.version = version;
  if (data.packages && data.packages[""]) data.packages[""].version = version;
  writeFileSync(lockPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function updateCargo(version) {
  const raw = readFileSync(cargoPath, "utf8");
  const next = raw.replace(/(\[package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/, `$1${version}$2`);
  if (next === raw && !raw.includes(`version = "${version}"`)) {
    throw new Error("Could not locate package version in src-tauri/Cargo.toml");
  }
  writeFileSync(cargoPath, next, "utf8");
}

function versions() {
  const pkg = readJson(packagePath).version;
  const tauri = readJson(tauriPath).version;
  const cargo = readFileSync(cargoPath, "utf8").match(/\[package\][\s\S]*?\nversion\s*=\s*"([^"]+)"/)?.[1];
  const lock = existsSync(lockPath) ? readJson(lockPath).version : undefined;
  return { package: pkg, tauri, cargo, lock };
}

const check = process.argv.includes("--check");
if (check) {
  const values = versions();
  const unique = new Set(Object.values(values));
  if (unique.size !== 1) {
    console.error("Version mismatch:", values);
    process.exit(1);
  }
  if (!semver.test(values.package)) {
    console.error(`package.json version is not semver: ${values.package}`);
    process.exit(1);
  }
  console.log(`Version OK: ${values.package}`);
  process.exit(0);
}

const next = desiredVersion(process.argv);
updatePackage(next);
updateTauri(next);
updateCargo(next);
updatePackageLock(next);
console.log(`Version set to ${next}`);
console.log("Remember to add a CHANGELOG entry and rebuild Cargo.lock via a cargo command.");
