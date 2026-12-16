import { playbackQueue, usePlaybackQueue } from "../lib/playbackQueue";
import { Icon } from "./Icon";

export function PlaybackQueueBar() {
  const queue = usePlaybackQueue();
  if (queue.items.length === 0) return null;
  const current = queue.items[queue.index];
  return (
    <section className="now-playing global-queue" aria-label="全局播放队列">
      <div className="now-playing-head">
        <span className="card-index">QUEUE / 播放队列</span>
        <strong>{current?.title ?? "队列结束"}</strong>
        <small>
          {queue.index >= 0 ? queue.index + 1 : 0} / {queue.items.length}
          {queue.error ? ` · ${queue.error}` : " · 跨页面继续播放"}
        </small>
      </div>
      <div className="now-playing-controls">
        <button
          type="button"
          className="transport-button"
          aria-label="上一首"
          title="上一首"
          onClick={() => void playbackQueue.advance(-1)}
        >
          <Icon name="previous" size={15} />
        </button>
        <button
          type="button"
          className="transport-button is-primary"
          aria-label={queue.paused ? "继续播放" : "暂停播放"}
          title={queue.paused ? "继续播放" : "暂停播放"}
          onClick={() => void playbackQueue.toggle()}
        >
          <Icon name={queue.paused ? "play" : "pause"} size={16} />
        </button>
        <button
          type="button"
          className="transport-button"
          aria-label="下一首"
          title="下一首"
          onClick={() => void playbackQueue.advance(1)}
        >
          <Icon name="next" size={15} />
        </button>
        <button
          type="button"
          className="transport-button"
          aria-label="停止队列"
          title="停止队列"
          onClick={() => void playbackQueue.stop()}
        >
          <Icon name="stop" size={14} />
        </button>
        <label className="auto-next">
          <input
            type="checkbox"
            checked={queue.autoNext}
            onChange={(event) => playbackQueue.setAutoNext(event.target.checked)}
          />
          <span>连续播放</span>
        </label>
      </div>
    </section>
  );
}
