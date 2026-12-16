import { t } from "../lib/i18n";
import { useEffect, useState } from "react";
import { isRegistered, register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { isDesktopRuntime, playSlot } from "../api";
import {
  DEFAULT_GLOBAL_SHORTCUTS,
  DEFAULT_TRANSPORT_SHORTCUTS,
  GLOBAL_HOTKEY_TOTAL,
  TRANSPORT_ACTION_LABELS,
  shortcutLabel,
} from "../lib/hotkeys";
import { playbackQueue } from "../lib/playbackQueue";

export interface GlobalHotkeyStatus {
  supported: boolean;
  enabled: boolean;
  loading: boolean;
  registered: number;
  total: number;
  errors: string[];
}

const initialStatus: GlobalHotkeyStatus = {
  supported: typeof window !== "undefined" && isDesktopRuntime(),
  enabled: false,
  loading: false,
  registered: 0,
  total: GLOBAL_HOTKEY_TOTAL,
  errors: [],
};

function friendlyError(label: string, reason: unknown): string {
  const message = reason instanceof Error ? reason.message : String(reason);
  if (/already registered|HotKey/i.test(message)) {
    return t("{0} 已被其他应用占用", [label]);
  }
  return t("{0} 注册失败：{1}", [label, message]);
}

export function useGlobalHotkeys(
  enabled: boolean,
  bindings: string[],
  transportBindings: string[] = DEFAULT_TRANSPORT_SHORTCUTS,
): GlobalHotkeyStatus {
  const [status, setStatus] = useState<GlobalHotkeyStatus>(initialStatus);

  useEffect(() => {
    if (!isDesktopRuntime()) {
      setStatus((current) => ({ ...current, supported: false, loading: false, registered: 0 }));
      return;
    }

    let active = true;
    const effectiveBindings =
      bindings.length === DEFAULT_GLOBAL_SHORTCUTS.length
        ? bindings
        : DEFAULT_GLOBAL_SHORTCUTS;
    const effectiveTransport =
      transportBindings.length === DEFAULT_TRANSPORT_SHORTCUTS.length
        ? transportBindings
        : DEFAULT_TRANSPORT_SHORTCUTS;
    setStatus((current) => ({
      ...current,
      supported: true,
      enabled,
      loading: enabled,
      errors: [],
      registered: 0,
    }));

    async function setup() {
      try {
        await unregisterAll();
      } catch {
        // A previous session or another window may already have released them.
      }
      if (!enabled) {
        if (active) {
          setStatus({
            supported: true,
            enabled: false,
            loading: false,
            registered: 0,
            total: GLOBAL_HOTKEY_TOTAL,
            errors: [],
          });
        }
        return;
      }

      let registered = 0;
      const errors: string[] = [];
      for (let slot = 0; slot < effectiveBindings.length; slot += 1) {
        if (!active) return;
        const shortcut = effectiveBindings[slot];
        if (!shortcut) continue;
        const label = shortcutLabel(shortcut);
        try {
          await register(shortcut, (event) => {
            if (event.state === "Pressed") {
              void playSlot(slot).catch(() => undefined);
            }
          });
          if (await isRegistered(shortcut)) {
            registered += 1;
          } else {
            errors.push(t("{0} 已被其他应用占用", [label]));
          }
        } catch (reason) {
          errors.push(friendlyError(label, reason));
        }
      }

      for (let action = 0; action < effectiveTransport.length; action += 1) {
        if (!active) return;
        const shortcut = effectiveTransport[action];
        if (!shortcut) continue;
        const label = TRANSPORT_ACTION_LABELS[action] ?? t("播放控制 {0}", [action + 1]);
        try {
          await register(shortcut, (event) => {
            if (event.state !== "Pressed") return;
            if (action === 0) void playbackQueue.toggle();
            else if (action === 1) void playbackQueue.advance(1);
            else if (action === 2) void playbackQueue.advance(-1);
            else if (action === 3) void playbackQueue.stop();
          });
          if (await isRegistered(shortcut)) {
            registered += 1;
          } else {
            errors.push(t("{0} 已被其他应用占用", [label]));
          }
        } catch (reason) {
          errors.push(friendlyError(label, reason));
        }
      }

      if (active) {
        setStatus({
          supported: true,
          enabled: true,
          loading: false,
          registered,
          total: GLOBAL_HOTKEY_TOTAL,
          errors,
        });
      }
    }

    void setup();
    return () => {
      active = false;
      void unregisterAll().catch(() => undefined);
    };
  }, [enabled, bindings, transportBindings]);

  return status;
}
