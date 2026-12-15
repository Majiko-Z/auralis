import { useEffect, useState } from "react";
import { isRegistered, register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { isDesktopRuntime, playSlot } from "../api";
import {
  DEFAULT_GLOBAL_SHORTCUTS,
  GLOBAL_HOTKEY_TOTAL,
  shortcutLabel,
} from "../lib/hotkeys";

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
    return `${label} 已被其他应用占用`;
  }
  return `${label} 注册失败：${message}`;
}

export function useGlobalHotkeys(
  enabled: boolean,
  bindings: string[],
): GlobalHotkeyStatus {
  const [status, setStatus] = useState<GlobalHotkeyStatus>(initialStatus);

  useEffect(() => {
    if (!isDesktopRuntime()) {
      setStatus((current) => ({ ...current, supported: false, loading: false, registered: 0 }));
      return;
    }

    let active = true;
    const effectiveBindings =
      bindings.length === GLOBAL_HOTKEY_TOTAL ? bindings : DEFAULT_GLOBAL_SHORTCUTS;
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
            errors.push(`${label} 已被其他应用占用`);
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
  }, [enabled, bindings]);

  return status;
}
