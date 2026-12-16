#!/usr/bin/env node
/**
 * Real Tauri/WebView2 smoke test for the release binary.
 *
 * Launches the app with WebView2 remote debugging enabled, connects through
 * Playwright, verifies that the React UI received backend bootstrap data,
 * switches to the light theme, verifies persistence after a reload, and saves
 * both theme screenshots. This exercises the actual Tauri command bridge, not
 * the browser-preview fallback.
 */
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exe = process.argv[2] ?? path.join("F:\\dev\\auralis-target", "release", "auralis.exe");
const artifacts = path.join(root, "artifacts", "desktop");
await mkdir(artifacts, { recursive: true });

if (!existsSync(exe)) {
  throw new Error(`Release binary not found: ${exe}. Run npm run tauri:build first.`);
}

function writeTestTone(path, seconds = 2) {
  const sampleRate = 48_000;
  const channels = 2;
  const frames = sampleRate * seconds;
  const dataSize = frames * channels * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * 2, 28);
  buffer.writeUInt16LE(channels * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  for (let frame = 0; frame < frames; frame += 1) {
    const time = frame / sampleRate;
    const envelope = 0.15 + 0.85 * Math.abs(Math.sin(time * Math.PI * 2.2));
    const value = Math.round(
      Math.sin(time * (330 + 180 * time) * Math.PI * 2) * 0.34 * envelope * 32767,
    );
    for (let channel = 0; channel < channels; channel += 1) {
      buffer.writeInt16LE(value, 44 + (frame * channels + channel) * 2);
    }
  }
  writeFileSync(path, buffer);
}

const fixtureDir = path.join(artifacts, `audio-${Date.now()}`);
await mkdir(fixtureDir, { recursive: true });
const testTonePath = path.join(fixtureDir, "音效测试.wav");
writeTestTone(testTonePath);
const libraryTonePath = path.join(fixtureDir, "库测试.wav");
writeTestTone(libraryTonePath);
const watchTonePath = path.join(fixtureDir, "变化检测.wav");
writeTestTone(watchTonePath, 2);

const app = spawn(exe, [], {
  cwd: path.dirname(exe),
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9333",
  },
  stdio: "ignore",
  windowsHide: false,
});

async function waitForCdp() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch("http://127.0.0.1:9333/json/version");
      if (response.ok) return;
    } catch {
      // WebView2 is still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("WebView2 remote debugging did not become available on port 9333.");
}

let browser;
try {
  await waitForCdp();
  browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => !candidate.url().startsWith("devtools://"));
  if (!page) {
    throw new Error(`No WebView page exposed by CDP. Pages: ${pages.map((p) => p.url()).join(", ")}`);
  }

  await page.locator(".page-header h1").waitFor({ timeout: 30000 });
  const boot = await page.evaluate(() => ({
    runtime: document.querySelector(".os-chip-label")?.textContent,
    dataTheme: document.documentElement.dataset.theme,
    bodyText: document.body.innerText.slice(0, 500),
  }));

  if (!boot.bodyText.includes("概览")) {
    throw new Error(`Unexpected UI content: ${boot.bodyText}`);
  }
  if (boot.bodyText.includes("浏览器预览")) {
    throw new Error("Desktop app rendered the browser-preview fallback instead of Tauri bootstrap data.");
  }
  if (!boot.runtime?.includes("Windows")) {
    throw new Error(`Expected real Windows system label, got: ${boot.runtime}`);
  }

  const onboardingVisible = await page.locator(".onboarding-overlay").isVisible();
  if (!onboardingVisible) {
    throw new Error("First-run onboarding did not appear on a fresh data root.");
  }
  await page.screenshot({ path: path.join(artifacts, "desktop-onboarding.png"), fullPage: false });
  await page.locator(".onboarding-close").click();
  await page.locator(".onboarding-overlay").waitFor({ state: "detached" });

  await page.keyboard.press("Control+k");
  await page.locator(".palette").waitFor();
  const paletteVisible = await page.locator(".palette").isVisible();
  await page.screenshot({ path: path.join(artifacts, "desktop-palette.png"), fullPage: false });
  await page.keyboard.press("Escape");
  await page.locator(".palette").waitFor({ state: "detached" });

  const initialLayout = await page.evaluate(() => {
    const main = document.querySelector(".main-scroll");
    const pageEl = document.querySelector(".page");
    return {
      mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
      pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
      width: window.innerWidth,
      height: window.innerHeight,
    };
  });

  await page.locator(".theme-switch button").nth(2).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(artifacts, "desktop-dark.png"), fullPage: false });

  await page.locator(".theme-switch button").nth(1).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(artifacts, "desktop-light.png"), fullPage: false });

  // Use dark for the persistence assertion: the host system currently prefers
  // light, so a backend that failed to persist would fall back to light and be
  // caught here.
  await page.locator(".theme-switch button").nth(2).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".page-header h1").waitFor({ timeout: 30000 });
  const persisted = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: window.localStorage.getItem("auralis.theme"),
  }));
  if (persisted.theme !== "dark") {
    throw new Error(`Theme did not persist through reload: ${JSON.stringify(persisted)}`);
  }

  const importResult = await page.evaluate(async (wavPath) => {
    const internals = window.__TAURI_INTERNALS__;
    return internals.invoke("import_audio", { paths: [wavPath] });
  }, testTonePath);
  if (!importResult || importResult.imported < 1) {
    throw new Error(`Desktop audio import failed: ${JSON.stringify(importResult)}`);
  }

  // Reload so the screenshot path also proves the SQLite-backed board survives
  // a fresh app page bootstrap rather than only the in-memory React state.
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".page-header h1").waitFor({ timeout: 30000 });
  await page.locator(".nav-item").filter({ hasText: "音效播放" }).click();
  await page.locator(".soundboard-page").waitFor();
  await page.locator(".pad-card:not(.is-empty) .pad-trigger").first().click();
  await page.waitForTimeout(250);
  const playback = await page.evaluate(async () => {
    return window.__TAURI_INTERNALS__.invoke("get_playback_state");
  });
  if (!playback.audioAvailable || playback.voices.length < 1) {
    throw new Error(`Desktop audio playback did not start: ${JSON.stringify(playback)}`);
  }
  await page.evaluate(() => {
    document.querySelector(".main-scroll")?.scrollTo({ top: 0, behavior: "auto" });
  });
  await page.waitForTimeout(150);
  const boardHeader = await page.evaluate(() => {
    const main = document.querySelector(".main-scroll");
    const header = document.querySelector(".soundboard-page .page-header");
    return {
      scrollTop: main?.scrollTop ?? null,
      headerTop: header?.getBoundingClientRect().top ?? null,
    };
  });
  await page.screenshot({ path: path.join(artifacts, "desktop-soundboard.png"), fullPage: false });
  await page.evaluate(async ({ wavPath }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    await invoke("stop_all");
    const board = await invoke("get_soundboard");
    const pad = board.slots.find((slot) => slot.sound)?.slot;
    if (pad === undefined) return;
    await invoke("clear_slot", { slot: pad });
    await invoke("import_audio", { paths: [wavPath] });
  }, { wavPath: testTonePath });

  const restored = await page.evaluate(async () => {
    const board = await window.__TAURI_INTERNALS__.invoke("get_soundboard");
    return board.slots.some((slot) => slot.sound);
  });
  if (!restored) {
    throw new Error("Cleared media could not be restored to a soundboard slot.");
  }

  const transportCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const board = await invoke("get_soundboard");
    const sound = board.slots.map((slot) => slot.sound).find(Boolean);
    if (!sound) throw new Error("no sound available for transport test");
    await invoke("play_sound", { id: sound.id });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const paused = await invoke("pause_sound", { id: sound.id });
    const pausedVoice = paused.voices.find((voice) => voice.soundId === sound.id);
    const seeked = await invoke("seek_sound", { id: sound.id, seconds: 1.0 });
    const seekedVoice = seeked.voices.find((voice) => voice.soundId === sound.id);
    const resumed = await invoke("resume_sound", { id: sound.id });
    const resumedVoice = resumed.voices.find((voice) => voice.soundId === sound.id);
    await invoke("stop_sound", { id: sound.id });
    return {
      paused: pausedVoice?.paused,
      position: seekedVoice?.positionSeconds,
      resumed: resumedVoice?.paused,
    };
  });
  if (transportCheck.paused !== true || transportCheck.resumed !== false || !(transportCheck.position >= 0.9)) {
    throw new Error(`Transport controls failed: ${JSON.stringify(transportCheck)}`);
  }

  await page.locator(".global-keys-card .switch").click();
  await page.waitForTimeout(2500);
  const globalHotkeyStatus = await page.evaluate(() => {
    const card = document.querySelector(".global-keys-card");
    return {
      text: card?.querySelector(".global-status")?.textContent?.trim() ?? "",
      errors: Array.from(card?.querySelectorAll(".hotkey-errors p") ?? []).map(
        (element) => element.textContent ?? "",
      ),
    };
  });
  const hotkeyMatch = globalHotkeyStatus.text.match(/(\d+)\/20 已注册/);
  if (!hotkeyMatch || Number(hotkeyMatch[1]) < 1) {
    throw new Error(`Global hotkeys did not register: ${JSON.stringify(globalHotkeyStatus)}`);
  }
  // Send Ctrl+Alt+1 at the OS level. The app can be unfocused; the global
  // shortcut handler should still play slot 1.
  try {
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "$w = New-Object -ComObject WScript.Shell; $w.SendKeys('^%1')",
      ],
      { stdio: "ignore", timeout: 10_000 },
    );
  } catch {
    // The assertion below still catches a missing playback; report only.
  }
  await page.waitForTimeout(500);
  const hotkeyPlayback = await page.evaluate(async () => {
    return window.__TAURI_INTERNALS__.invoke("get_playback_state");
  });
  const hotkeyTriggered = hotkeyPlayback.voices.length > 0;
  if (!hotkeyTriggered) {
    throw new Error(`Global hotkey did not trigger playback: ${JSON.stringify(hotkeyPlayback)}`);
  }
  await page.evaluate(async () => {
    await window.__TAURI_INTERNALS__.invoke("stop_all");
  });

  await page.locator(".global-keys-card").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(artifacts, "desktop-hotkeys.png"), fullPage: false });

  // Exercise the output rebuild control (also the path used after a device
  // reset). The polled playback state must converge back to a ready device.
  await page.locator(".audio-reconnect").click();
  await page.waitForTimeout(1800);
  const reconnectedAudio = await page.evaluate(async () => {
    return window.__TAURI_INTERNALS__.invoke("get_playback_state");
  });
  if (!reconnectedAudio.audio?.available) {
    throw new Error(`Audio reconnect failed: ${JSON.stringify(reconnectedAudio.audio)}`);
  }

  const libraryCheck = await page.evaluate(async ({ wavPath }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const imported = await invoke("import_audio", { paths: [wavPath], assignSlots: false });
    const before = await invoke("get_library", { query: "", filter: "all" });
    const entry = before.sounds.find((item) => item.sound.title === "库测试");
    if (!entry) return { imported: imported.imported, found: false };
    const assigned = await invoke("assign_sound_slot", {
      soundId: entry.sound.id,
      slot: 5,
    });
    const assignedEntry = assigned.sounds.find((item) => item.sound.id === entry.sound.id);
    const created = await invoke("create_collection", { name: "环境" });
    const collection = created.collections.find((item) => item.name === "环境");
    const moved = await invoke("set_sound_collection", {
      soundId: entry.sound.id,
      collectionId: collection.id,
    });
    const movedEntry = moved.sounds.find((item) => item.sound.id === entry.sound.id);
    const tagged = await invoke("set_sound_tags", {
      soundId: entry.sound.id,
      tags: ["雨", "环境"],
    });
    const taggedEntry = tagged.sounds.find((item) => item.sound.id === entry.sound.id);
    const searched = await invoke("get_library", { query: "库测试", filter: "all" });
    const collectionFiltered = await invoke("get_library", {
      query: "",
      filter: "all",
      collectionId: collection.id,
      tag: "雨",
    });
    return {
      imported: imported.imported,
      found: true,
      soundId: entry.sound.id,
      assignedSlot: assignedEntry?.assignedSlot ?? null,
      searchHits: searched.sounds.length,
      collectionId: collection.id,
      collectionName: movedEntry?.collectionId === collection.id ? "环境" : null,
      tags: taggedEntry?.tags ?? [],
      collectionFilterHits: collectionFiltered.sounds.length,
    };
  }, { wavPath: libraryTonePath });
  if (
    !libraryCheck.found ||
    libraryCheck.imported < 1 ||
    libraryCheck.assignedSlot !== 5 ||
    libraryCheck.searchHits !== 1 ||
    libraryCheck.collectionName !== "环境" ||
    !libraryCheck.tags.includes("雨") ||
    libraryCheck.collectionFilterHits !== 1
  ) {
    throw new Error(`Library import/assign/search failed: ${JSON.stringify(libraryCheck)}`);
  }

  const duplicateCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const filtered = await invoke("get_library", {
      query: "",
      filter: "duplicates",
    });
    const scan = await invoke("scan_duplicates");
    return {
      filtered: filtered.sounds.length,
      groups: scan.library.duplicateGroups,
      files: scan.library.duplicateFiles,
      scanned: scan.scanned,
    };
  });
  if (duplicateCheck.groups < 1 || duplicateCheck.files < 2 || duplicateCheck.filtered < 2) {
    throw new Error(`Duplicate detection failed: ${JSON.stringify(duplicateCheck)}`);
  }

  await page.keyboard.press("Control+k");
  await page.locator(".palette").waitFor();
  await page.locator(".palette-input input").fill("库测试");
  await page.locator(".palette-item").first().waitFor();
  const globalSearch = await page.evaluate(() => ({
    count: document.querySelectorAll(".palette-item").length,
    text: document.querySelector(".palette-list")?.textContent ?? "",
    active: document.querySelector(".palette-item.is-active")?.textContent ?? "",
  }));
  await page.screenshot({ path: path.join(artifacts, "desktop-global-search.png"), fullPage: false });
  await page.keyboard.press("Escape");
  await page.locator(".palette").waitFor({ state: "detached" });
  if (!globalSearch.text.includes("素材") || !globalSearch.text.includes("库测试")) {
    throw new Error(`Global search did not find library sound: ${JSON.stringify(globalSearch)}`);
  }

  const relocatedPath = path.join(fixtureDir, "库测试-新位置.wav");
  copyFileSync(libraryTonePath, relocatedPath);
  unlinkSync(libraryTonePath);
  const relocationCheck = await page.evaluate(async ({ soundId, nextPath }) => {
    const library = await window.__TAURI_INTERNALS__.invoke("relocate_sound", {
      id: soundId,
      path: nextPath,
    });
    const entry = library.sounds.find((item) => item.sound.id === soundId);
    return {
      missing: entry?.sound.missing ?? true,
      path: entry?.sound.path ?? "",
      assignedSlot: entry?.assignedSlot ?? null,
      tags: entry?.tags ?? [],
    };
  }, { soundId: libraryCheck.soundId, nextPath: relocatedPath });
  if (
    relocationCheck.missing ||
    relocationCheck.path !== relocatedPath ||
    relocationCheck.assignedSlot !== 5 ||
    !relocationCheck.tags.includes("雨")
  ) {
    throw new Error(`Library relocation failed: ${JSON.stringify(relocationCheck)}`);
  }

  const batchCheck = await page.evaluate(async ({ collectionId }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const all = await invoke("get_library", { query: "", filter: "all" });
    const ids = all.sounds.map((item) => item.sound.id);
    const moved = await invoke("batch_move_sounds", { soundIds: ids, collectionId });
    const tagged = await invoke("batch_add_tags", { soundIds: ids, tags: ["批量"] });
    const filtered = await invoke("get_library", {
      query: "",
      filter: "all",
      collectionId,
      tag: "批量",
      sort: "title",
    });
    return {
      moved: moved.sounds.filter((item) => item.collectionId === collectionId).length,
      tagged: tagged.sounds.filter((item) => item.tags.includes("批量")).length,
      filtered: filtered.sounds.length,
    };
  }, { collectionId: libraryCheck.collectionId });
  if (batchCheck.moved < 2 || batchCheck.tagged < 2 || batchCheck.filtered < 2) {
    throw new Error(`Library batch operations failed: ${JSON.stringify(batchCheck)}`);
  }

  await page.locator(".nav-item").filter({ hasText: "音乐库" }).click();
  await page.locator(".library-page").waitFor();
  await page.locator(".library-row").first().waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(artifacts, "desktop-library.png"), fullPage: false });

  await page.locator(".library-row-check input").nth(0).check();
  await page.locator(".library-row-check input").nth(1).check();
  await page.waitForTimeout(150);
  const batchBarVisible = await page.locator(".batch-bar").isVisible();
  if (!batchBarVisible) throw new Error("Batch bar did not appear after selecting library rows");
  await page.screenshot({ path: path.join(artifacts, "desktop-library-batch.png"), fullPage: false });

  await page.locator(".view-toggle button").filter({ hasText: "表格" }).click();
  await page.locator(".library-table-head").waitFor();
  await page.locator(".library-table-row").first().waitFor();
  await page.waitForTimeout(200);
  const tableRowCount = await page.locator(".library-table-row").count();
  if (tableRowCount < 2) {
    throw new Error(`Table view did not render library rows: ${tableRowCount}`);
  }
  await page.screenshot({ path: path.join(artifacts, "desktop-library-table.png"), fullPage: false });

  await page.locator(".view-toggle button").filter({ hasText: "卡片" }).click();
  await page.locator(".library-card").first().waitFor();
  await page.waitForTimeout(200);
  const gridCardCount = await page.locator(".library-card").count();
  if (gridCardCount < 2) {
    throw new Error(`Card grid did not render library items: ${gridCardCount}`);
  }
  await page.screenshot({ path: path.join(artifacts, "desktop-library-grid.png"), fullPage: false });

  await page.locator(".library-play-all").click();
  await page.locator(".global-queue").waitFor();
  await page.waitForTimeout(350);
  const queueUi = await page.evaluate(() => ({
    text: document.querySelector(".global-queue")?.textContent ?? "",
    title: document.querySelector(".global-queue .now-playing-head strong")?.textContent ?? "",
  }));
  if (!queueUi.text.includes("播放队列") || !queueUi.title) {
    throw new Error(`Library queue did not start: ${JSON.stringify(queueUi)}`);
  }
  await page.locator(".nav-item").filter({ hasText: "概览" }).click();
  await page.locator(".global-queue").waitFor();
  const queueAcrossPages = await page.evaluate(() => ({
    title: document.querySelector(".global-queue .now-playing-head strong")?.textContent ?? "",
  }));
  await page.locator(".nav-item").filter({ hasText: "音乐库" }).click();
  await page.locator(".library-page").waitFor();
  await page.waitForTimeout(2600);
  const queueAfter = await page.evaluate(() => ({
    title: document.querySelector(".global-queue .now-playing-head strong")?.textContent ?? "",
  }));
  await page.screenshot({ path: path.join(artifacts, "desktop-library-queue.png"), fullPage: false });
  await page.locator('.global-queue .transport-button[aria-label="停止队列"]').click();
  await page.waitForTimeout(250);

  const removedLibrary = await page.evaluate(async ({ soundId, collectionId }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const library = await invoke("batch_remove_sounds", { soundIds: [soundId] });
    const cleaned = await invoke("delete_collection", { id: collectionId });
    return { total: library.total, collections: cleaned.collections.length };
  }, { soundId: libraryCheck.soundId, collectionId: libraryCheck.collectionId });

  const dropDir = path.join(fixtureDir, "drop-folder");
  mkdirSync(dropDir, { recursive: true });
  copyFileSync(testTonePath, path.join(dropDir, "drop-a.wav"));
  copyFileSync(relocatedPath, path.join(dropDir, "drop-b.wav"));
  const directoryImport = await page.evaluate(async (dir) => {
    return window.__TAURI_INTERNALS__.invoke("import_audio", {
      paths: [dir],
      assignSlots: false,
    });
  }, dropDir);
  if (directoryImport.imported < 2) {
    throw new Error(`Directory import failed: ${JSON.stringify(directoryImport)}`);
  }

  const duplicateResolveCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const duplicates = await invoke("get_library", { query: "", filter: "duplicates" });
    const keepId = duplicates.sounds[0]?.sound.id;
    if (!keepId) return { before: 0, after: 0, groups: -1 };
    const after = await invoke("resolve_duplicates", { keepId });
    return {
      before: duplicates.sounds.length,
      after: after.total,
      groups: after.duplicateGroups,
    };
  });
  if (duplicateResolveCheck.before < 2 || duplicateResolveCheck.after !== 1 || duplicateResolveCheck.groups !== 0) {
    throw new Error(`Duplicate resolution failed: ${JSON.stringify(duplicateResolveCheck)}`);
  }

  const metadataCheck = await page.evaluate(async ({ fixtures }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    await invoke("import_audio", {
      paths: [fixtures.mp3, fixtures.flac, fixtures.mp4, fixtures.watch],
      assignSlots: false,
    });
    const library = await invoke("get_library", { query: "", filter: "all" });
    const find = (title) => library.sounds.find((item) => item.sound.title === title);
    const mp3 = find("Mp3 Title");
    const flac = find("Flac Title");
    const video = find("Mp4 Title");
    const cover = mp3 ? await invoke("get_sound_cover", { id: mp3.sound.id }) : null;
    const watch = find("变化检测");
    return {
      mp3: mp3
        ? { artist: mp3.sound.artist, album: mp3.sound.album, cover: mp3.sound.hasCover }
        : null,
      flac: flac
        ? { artist: flac.sound.artist, album: flac.sound.album, cover: flac.sound.hasCover }
        : null,
      video: video ? { duration: video.sound.durationMs, audio: video.sound.sampleRate } : null,
      coverPrefix: typeof cover === "string" ? cover.slice(0, 16) : null,
      watchId: watch?.sound.id ?? null,
      watchDuration: watch?.sound.durationMs ?? null,
    };
  }, {
    fixtures: {
      mp3: path.join(root, "src-tauri", "tests", "fixtures", "tagged.mp3"),
      flac: path.join(root, "src-tauri", "tests", "fixtures", "tagged.flac"),
      mp4: path.join(root, "src-tauri", "tests", "fixtures", "video.mp4"),
      watch: watchTonePath,
    },
  });
  if (
    metadataCheck.mp3?.artist !== "Mp3 Artist" ||
    metadataCheck.mp3?.album !== "Mp3 Album" ||
    metadataCheck.mp3?.cover !== true ||
    metadataCheck.flac?.artist !== "Flac Artist" ||
    metadataCheck.flac?.album !== "Flac Album" ||
    metadataCheck.flac?.cover !== true ||
    !metadataCheck.video ||
    metadataCheck.video.duration < 900 ||
    metadataCheck.video.audio <= 0 ||
    !metadataCheck.coverPrefix?.startsWith("data:image/") ||
    !metadataCheck.watchId
  ) {
    throw new Error(`Metadata/cover/video import failed: ${JSON.stringify(metadataCheck)}`);
  }
  writeTestTone(watchTonePath, 1);
  await page.waitForTimeout(9_500);
  const watchCheck = await page.evaluate(async (soundId) => {
    const library = await window.__TAURI_INTERNALS__.invoke("get_library", {
      query: "",
      filter: "all",
    });
    return library.sounds.find((item) => item.sound.id === soundId)?.sound.durationMs ?? -1;
  }, metadataCheck.watchId);
  if (watchCheck < 900 || watchCheck > 1100) {
    throw new Error(`File watcher did not refresh changed file: ${JSON.stringify({ watchCheck })}`);
  }

  const deviceCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const devices = await invoke("get_audio_devices");
    const current = await invoke("get_playback_state");
    const chosen =
      devices.outputs.find((device) => device.name === current.audio.deviceName) ??
      devices.outputs[0];
    const selected = await invoke("set_output_device", { name: chosen.name });
    const reset = await invoke("set_output_device", { name: null });
    const voiceDevice =
      devices.outputs.find((device) => device.name !== current.audio.deviceName) ??
      devices.outputs[0];
    const voiceOn = await invoke("configure_voice", {
      enabled: true,
      device: voiceDevice.name,
      volume: 0.4,
      delayMs: 80,
    });
    const systemOn = await invoke("set_system_voice_route", { enabled: true });
    const systemGain = await invoke("set_system_voice_volume", { volume: 0.55 });
    const systemDelay = await invoke("set_system_voice_delay", { delayMs: 120 });
    const systemMuted = await invoke("set_system_voice_mute", { muted: true });
    const systemUnmuted = await invoke("set_system_voice_mute", { muted: false });
    const systemOff = await invoke("set_system_voice_route", { enabled: false });
    const routeOff = await invoke("set_soundboard_voice_send", { enabled: false });
    const routeOn = await invoke("set_soundboard_voice_send", { enabled: true });
    const voiceOff = await invoke("configure_voice", {
      enabled: false,
      device: voiceDevice.name,
      volume: 0.4,
      delayMs: 80,
    });
    return {
      outputs: devices.outputs.length,
      inputs: devices.inputs.length,
      selected: chosen.name,
      selectedAvailable: selected.available,
      resumed: reset.available,
      virtualInputs: devices.inputs.filter((device) => device.isVirtual).length,
      voiceDevice: voiceDevice.name,
      voiceEnabled: voiceOn.enabled,
      voiceAvailable: voiceOn.audio.available,
      delayMs: voiceOn.delayMs,
      systemRouteOn: systemOn.systemRoute,
      systemVolume: systemGain.systemVolume,
      systemDelayMs: systemDelay.systemDelayMs,
      systemMuted: systemMuted.systemMuted,
      systemUnmuted: systemUnmuted.systemMuted,
      systemRouteOff: systemOff.systemRoute,
      routeOff: routeOff.soundboardSend,
      routeOn: routeOn.soundboardSend,
      voiceDisabled: !voiceOff.enabled,
    };
  });
  if (
    deviceCheck.outputs < 1 ||
    !deviceCheck.selectedAvailable ||
    !deviceCheck.resumed ||
    !deviceCheck.voiceEnabled ||
    !deviceCheck.voiceAvailable ||
    deviceCheck.delayMs !== 80 ||
    !deviceCheck.systemRouteOn ||
    deviceCheck.systemVolume !== 0.55 ||
    deviceCheck.systemDelayMs !== 120 ||
    !deviceCheck.systemMuted ||
    deviceCheck.systemUnmuted ||
    deviceCheck.systemRouteOff ||
    deviceCheck.routeOff ||
    !deviceCheck.routeOn ||
    !deviceCheck.voiceDisabled
  ) {
    throw new Error(`Audio device inventory/selection failed: ${JSON.stringify(deviceCheck)}`);
  }

  const audioSessions = await page.evaluate(async () => {
    return window.__TAURI_INTERNALS__.invoke("get_audio_sessions");
  });
  if (!Array.isArray(audioSessions)) {
    throw new Error(`Audio sessions were not returned as an array: ${JSON.stringify(audioSessions)}`);
  }
  await page.locator(".nav-item").filter({ hasText: "设备占用" }).click();
  await page.locator(".devices-page").waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(artifacts, "desktop-device-usage.png"), fullPage: false });

  const appCapture = await page.evaluate(async (selfPid) => {
    // Use the app's own process: always alive and capturable, unlike an
    // arbitrary inactive game session that can make process-loopback startup slow.
    const targets = [{ pid: selfPid, processName: "auralis.exe" }];
    const invoke = window.__TAURI_INTERNALS__.invoke;
    let started = [];
    for (const [index, target] of targets.entries()) {
      started = await invoke("start_app_capture", {
        pid: target.pid,
        gain: index === 0 ? 0.7 : 0.4,
        delayMs: 80,
        route: "voice",
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
    const system = await invoke("start_loopback");
    const statuses = await invoke("get_app_captures");
    const muted = await invoke("set_app_capture_mute", { pid: targets[0].pid, muted: true });
    const unmuted = await invoke("set_app_capture_mute", { pid: targets[0].pid, muted: false });
    const routeMain = await invoke("set_app_capture_route", { pid: targets[0].pid, route: "main" });
    const routeBoth = await invoke("set_app_capture_route", { pid: targets[0].pid, route: "both" });
    const routeVoice = await invoke("set_app_capture_route", { pid: targets[0].pid, route: "voice" });
    const saved = await invoke("get_saved_app_captures");
    const stopped = await invoke("stop_all_app_captures");
    const savedAfterStop = await invoke("get_saved_app_captures");
    const systemStopped = await invoke("stop_loopback");
    return {
      requested: targets.map((target) => ({ pid: target.pid, name: target.processName })),
      started: started.length,
      running: statuses.filter((status) => status.running).length,
      gains: statuses.map((status) => status.gain),
      delays: statuses.map((status) => status.delayMs),
      frames: statuses.reduce((sum, status) => sum + status.frames, 0),
      muted: muted.find((status) => status.pid === targets[0].pid)?.muted,
      unmuted: unmuted.find((status) => status.pid === targets[0].pid)?.muted,
      routeMain: routeMain.find((status) => status.pid === targets[0].pid)?.route,
      routeBoth: routeBoth.find((status) => status.pid === targets[0].pid)?.route,
      routeVoice: routeVoice.find((status) => status.pid === targets[0].pid)?.route,
      systemRunning: system.running && system.available,
      systemStopped: !systemStopped.running,
      stopped: stopped.length,
      savedCount: saved.length,
      savedRoute: saved[0]?.route,
      savedAfterStop: savedAfterStop.length,
    };
  }, app.pid);
  if (
    appCapture.started !== appCapture.requested.length ||
    appCapture.running !== appCapture.requested.length ||
    appCapture.stopped !== 0 ||
    appCapture.muted !== true ||
    appCapture.unmuted !== false ||
    appCapture.routeMain !== "main" ||
    appCapture.routeBoth !== "both" ||
    appCapture.routeVoice !== "voice" ||
    !appCapture.systemRunning ||
    !appCapture.systemStopped ||
    !appCapture.gains.includes(0.7) ||
    !appCapture.delays.includes(80) ||
    appCapture.savedCount < 1 ||
    appCapture.savedRoute !== "voice" ||
    appCapture.savedAfterStop !== 0
  ) {
    throw new Error(`Application capture failed: ${JSON.stringify(appCapture)}`);
  }

  const loopback = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const started = await invoke("start_loopback");
    await new Promise((resolve) => setTimeout(resolve, 700));
    const status = await invoke("get_loopback_status");
    const stopped = await invoke("stop_loopback");
    return {
      started: started.running && started.available,
      running: status.running,
      available: status.available,
      peak: status.peak,
      sampleRate: status.sampleRate,
      stopped: !stopped.running,
    };
  });
  if (!loopback.started || !loopback.running || !loopback.available || !loopback.stopped) {
    throw new Error(`System loopback capture failed: ${JSON.stringify(loopback)}`);
  }
  await page.locator(".nav-item").filter({ hasText: "应用转发" }).click();
  await page.locator(".capture-page").waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(artifacts, "desktop-capture.png"), fullPage: false });

  await page.locator(".nav-item").filter({ hasText: "设置" }).click();
  await page.locator(".settings-audio").waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(artifacts, "desktop-devices.png"), fullPage: false });

  await page.locator(".nav-item").filter({ hasText: "设置" }).click();
  await page.locator(".settings-page").waitFor();
  await page.locator(".vb-cable-actions").waitFor();
  await page.locator(".virtual-cable-status").scrollIntoViewIfNeeded();
  const vbCableUi = await page.evaluate(() => ({
    text: document.querySelector(".vb-cable-actions")?.textContent ?? "",
    attribution: document.querySelector(".vb-cable-attribution")?.textContent ?? "",
  }));
  await page.screenshot({ path: path.join(artifacts, "desktop-vb-cable.png"), fullPage: false });
  if (!vbCableUi.text.includes("VB-CABLE") || !vbCableUi.attribution.includes("vb-cable.com")) {
    throw new Error(`VB-CABLE settings panel missing: ${JSON.stringify(vbCableUi)}`);
  }

  await page.locator(".hotkey-panel").scrollIntoViewIfNeeded();
  const hotkeyUi = await page.evaluate(() => ({
    text: document.querySelector(".hotkey-panel")?.textContent ?? "",
    rows: document.querySelectorAll(".hotkey-row").length,
  }));
  await page.screenshot({ path: path.join(artifacts, "desktop-hotkeys.png"), fullPage: false });
  if (!hotkeyUi.text.includes("全局快捷键") || hotkeyUi.rows !== 20) {
    throw new Error(`Global hotkey panel missing: ${JSON.stringify(hotkeyUi)}`);
  }

  await page.locator(".hotkey-row .hotkey-record").first().click();
  await page.waitForTimeout(250);
  await page.keyboard.press("Control+Alt+Shift+F9");
  await page.waitForTimeout(2500);
  const customHotkeyRegistered = await page.evaluate(async () => {
    return window.__TAURI_INTERNALS__.invoke("plugin:global-shortcut|is_registered", {
      shortcut: "CommandOrControl+Alt+Shift+F9",
    });
  });
  if (customHotkeyRegistered !== true) {
    throw new Error("Custom global hotkey was not registered");
  }
  await page.locator(".hotkey-panel .button").filter({ hasText: "恢复默认" }).click();
  await page.waitForTimeout(2500);

  const hotkeyCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const bootstrap = await invoke("bootstrap");
    const original = bootstrap.globalHotkeys;
    const next = [...original];
    next[0] = "CommandOrControl+Alt+Shift+F9";
    const saved = await invoke("set_global_hotkey_bindings", { bindings: next });
    await invoke("set_global_hotkey_bindings", { bindings: original });
    return { length: original.length, saved: saved[0], restored: original[0] };
  });
  if (hotkeyCheck.length !== 16 || hotkeyCheck.saved !== "CommandOrControl+Alt+Shift+F9") {
    throw new Error(`Global hotkey binding failed: ${JSON.stringify(hotkeyCheck)}`);
  }

  const transportHotkeyCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const bootstrap = await invoke("bootstrap");
    const original = bootstrap.globalTransportHotkeys;
    const next = [...original];
    next[0] = "CommandOrControl+Alt+Shift+F10";
    const saved = await invoke("set_global_transport_hotkey_bindings", { bindings: next });
    await invoke("set_global_transport_hotkey_bindings", { bindings: original });
    return { length: original.length, saved: saved[0], restored: original[0] };
  });
  if (
    transportHotkeyCheck.length !== 4 ||
    transportHotkeyCheck.saved !== "CommandOrControl+Alt+Shift+F10"
  ) {
    throw new Error(`Transport hotkey binding failed: ${JSON.stringify(transportHotkeyCheck)}`);
  }

  const autostartCheck = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const enabled = await invoke("set_autostart", { enabled: true });
    const bootstrap = await invoke("bootstrap");
    const disabled = await invoke("set_autostart", { enabled: false });
    const after = await invoke("bootstrap");
    return { enabled, on: bootstrap.autostart, disabled, off: after.autostart };
  });
  if (
    autostartCheck.enabled !== true ||
    autostartCheck.on !== true ||
    autostartCheck.disabled !== false ||
    autostartCheck.off !== false
  ) {
    throw new Error(`Autostart toggle failed: ${JSON.stringify(autostartCheck)}`);
  }
  const autostartUi = await page.evaluate(() => {
    const text = document.querySelector(".settings-page")?.textContent ?? "";
    return { hasStartup: text.includes("启动与后台"), hasAutostart: text.includes("开机启动") };
  });
  if (!autostartUi.hasStartup || !autostartUi.hasAutostart) {
    throw new Error(`Startup settings panel missing: ${JSON.stringify(autostartUi)}`);
  }

  const guidePath = await page.evaluate(async () => {
    return window.__TAURI_INTERNALS__.invoke("user_guide_path");
  });
  const guideBytes = readFileSync(guidePath);
  if (
    guideBytes.length < 100_000 ||
    guideBytes[0] !== 0x25 || guideBytes[1] !== 0x50 || guideBytes[2] !== 0x44 || guideBytes[3] !== 0x46
  ) {
    throw new Error(`Bundled user guide is missing or not a PDF: ${guidePath}`);
  }

  const diagnosticsPath = path.join(artifacts, "diagnostics-test.json");
  const exportedDiagnostics = await page.evaluate(async (target) => {
    return window.__TAURI_INTERNALS__.invoke("export_diagnostics", { path: target });
  }, diagnosticsPath);
  const diagnostics = JSON.parse(readFileSync(diagnosticsPath, "utf8"));
  if (
    exportedDiagnostics !== diagnosticsPath ||
    diagnostics.product !== "Auralis" ||
    diagnostics.diagnosticsSchemaVersion !== 1 ||
    !diagnostics.appVersion ||
    !diagnostics.audio ||
    !Array.isArray(diagnostics.logs) ||
    JSON.stringify(diagnostics).includes("data:audio")
  ) {
    throw new Error(`Diagnostics export failed: ${JSON.stringify(diagnostics).slice(0, 500)}`);
  }

  const result = {
    generatedAt: new Date().toISOString(),
    exe,
    runtimeLabel: boot.runtime,
    initialTheme: boot.dataTheme,
    initialLayout,
    onboardingVisible,
    paletteVisible,
    persistedTheme: persisted.theme,
    desktopFallbackDetected: boot.bodyText.includes("浏览器预览"),
    audioImported: importResult.imported,
    globalSearch,
    diagnosticsPath: exportedDiagnostics,
    guidePath,
    vbCableUi,
    hotkeyUi,
    hotkeyCheck,
    customHotkeyRegistered,
    transportCheck,
    audioPlaybackVoices: playback.voices.length,
    audioDevice: playback.audioAvailable,
    soundboardScrollTop: boardHeader.scrollTop,
    soundboardHeaderTop: boardHeader.headerTop,
    restoredClearedSound: restored,
    globalHotkeysStatus: globalHotkeyStatus,
    globalHotkeyTriggered: hotkeyTriggered,
    reconnectedAudio: reconnectedAudio.audio,
    libraryCheck,
    queueCheck: { queueUi, queueAfter, queueAcrossPages },
    autostartCheck,
    transportHotkeyCheck,
    batchCheck,
    batchBarVisible,
    tableRowCount,
    gridCardCount,
    relocationCheck,
    duplicateCheck,
    directoryImportCount: directoryImport.imported,
    duplicateResolveCheck,
    metadataCheck,
    watchCheck,
    libraryTotalAfterRemove: removedLibrary.total,
    libraryCollectionsAfterDelete: removedLibrary.collections,
    deviceCheck,
    audioSessions,
    appCapture,
    loopback,
  };
  await writeFile(path.join(artifacts, "desktop-check.json"), `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(result, null, 2));
} finally {
  try {
    if (browser) await browser.close();
  } catch {
    // closing a WebView debug connection can race with app shutdown
  }
  try {
    execFileSync("taskkill.exe", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    // already exited
  }
}
