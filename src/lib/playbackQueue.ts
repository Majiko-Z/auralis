import { useSyncExternalStore } from "react";
import type { SoundView } from "../types";
import {
  getPlaybackState,
  isDesktopRuntime,
  pauseSound,
  playSound,
  resumeSound,
  stopSound,
} from "../api";

export interface PlaybackQueueSnapshot {
  items: SoundView[];
  index: number;
  autoNext: boolean;
  paused: boolean;
  busy: boolean;
  error: string | null;
}

const emptySnapshot: PlaybackQueueSnapshot = {
  items: [],
  index: -1,
  autoNext: true,
  paused: false,
  busy: false,
  error: null,
};

class PlaybackQueue {
  private snapshot: PlaybackQueueSnapshot = emptySnapshot;
  private listeners = new Set<() => void>();
  private voiceSeen = false;
  private advancing = false;
  private timer: number | null = null;
  private polling = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private publish(patch: Partial<PlaybackQueueSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private startPolling() {
    if (this.polling || typeof window === "undefined") return;
    this.polling = true;
    const tick = async () => {
      const { items, index } = this.snapshot;
      if (items.length === 0 || index < 0) {
        this.polling = false;
        this.timer = null;
        return;
      }
      try {
        const state = await getPlaybackState();
        const current = items[index];
        const voice = current
          ? state.voices.find((entry) => entry.soundId === current.id)
          : undefined;
        if (voice) {
          this.voiceSeen = true;
          if (this.snapshot.paused !== voice.paused) this.publish({ paused: voice.paused });
        } else if (this.voiceSeen && !this.advancing) {
          this.voiceSeen = false;
          if (this.snapshot.autoNext) {
            void this.advance(1, false);
          } else {
            this.publish({ paused: false });
          }
        }
      } catch {
        // Keep the queue alive on a transient audio poll error.
      }
      if (this.polling && this.snapshot.items.length > 0 && this.snapshot.index >= 0) {
        this.timer = window.setTimeout(() => void tick(), 220);
      } else {
        this.polling = false;
        this.timer = null;
      }
    };
    this.timer = window.setTimeout(() => void tick(), 220);
  }

  private stopPolling() {
    this.polling = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  async playIndex(index: number, allowWrap = true) {
    if (!isDesktopRuntime() || this.snapshot.items.length === 0) return;
    if (this.advancing) return;
    this.advancing = true;
    try {
      let targetIndex = index;
      if (targetIndex < 0 || targetIndex >= this.snapshot.items.length) {
        if (!allowWrap) {
          const current = this.snapshot.items[this.snapshot.index];
          if (current) await stopSound(current.id);
          this.voiceSeen = false;
          this.publish({ paused: false });
          return;
        }
        targetIndex =
          (targetIndex + this.snapshot.items.length) % this.snapshot.items.length;
      }
      const current = this.snapshot.items[this.snapshot.index];
      if (current) {
        try {
          await stopSound(current.id);
        } catch {
          // The previous voice may already have ended.
        }
      }
      const target = this.snapshot.items[targetIndex];
      if (!target) return;
      const next = await playSound(target.id);
      this.voiceSeen = true;
      this.publish({
        index: targetIndex,
        paused: false,
        busy: false,
        error: null,
      });
      if (next.voices.length > 0) this.startPolling();
    } catch (reason) {
      this.publish({
        busy: false,
        error: reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      this.advancing = false;
    }
  }

  async playAll(items: SoundView[], autoNext = true) {
    if (!isDesktopRuntime()) return;
    this.stopPolling();
    const current = this.snapshot.items[this.snapshot.index];
    if (current) {
      try {
        await stopSound(current.id);
      } catch {
        // Ignore a stale voice.
      }
    }
    this.voiceSeen = false;
    this.advancing = false;
    this.publish({
      items,
      index: items.length > 0 ? 0 : -1,
      autoNext,
      paused: false,
      busy: items.length > 0,
      error: null,
    });
    if (items.length > 0) {
      await this.playIndex(0, false);
      this.startPolling();
    }
  }

  async advance(delta: number, allowWrap = true) {
    const { items, index } = this.snapshot;
    if (items.length === 0) return;
    const target = index < 0 ? 0 : index + delta;
    await this.playIndex(target, allowWrap);
  }

  async toggle() {
    const { items, index, paused } = this.snapshot;
    const current = items[index];
    if (!current) return;
    try {
      const state = paused
        ? await resumeSound(current.id)
        : await pauseSound(current.id);
      this.publish({ paused: state.voices.find((v) => v.soundId === current.id)?.paused ?? !paused });
    } catch (reason) {
      this.publish({
        error: reason instanceof Error ? reason.message : String(reason),
      });
    }
  }

  async stop(clear = true) {
    const current = this.snapshot.items[this.snapshot.index];
    if (current) {
      try {
        await stopSound(current.id);
      } catch {
        // Ignore a stale voice.
      }
    }
    this.stopPolling();
    this.voiceSeen = false;
    if (clear) {
      this.publish({ ...emptySnapshot });
    } else {
      this.publish({ paused: false });
    }
  }

  setAutoNext(autoNext: boolean) {
    this.publish({ autoNext });
  }
}

export const playbackQueue = new PlaybackQueue();

export function usePlaybackQueue(): PlaybackQueueSnapshot {
  return useSyncExternalStore(
    playbackQueue.subscribe,
    playbackQueue.getSnapshot,
    playbackQueue.getSnapshot,
  );
}
