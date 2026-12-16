import { t } from "../lib/i18n";
import { playbackQueue, usePlaybackQueue } from "../lib/playbackQueue";
import { Icon } from "./Icon";

export function PlaybackQueueBar() {
  const queue = usePlaybackQueue();
  if (queue.items.length === 0) return null;
  const current = queue.items[queue.index];
  return (
    <section className="now-playing global-queue" aria-label={t("全局播放队列")}>
      <div className="now-playing-head">
        <span className="card-index">{t("QUEUE / 播放队列")}</span>
        <strong>{current?.title ?? t("队列结束")}</strong>
        <small>
          {queue.index >= 0 ? queue.index + 1 : 0} / {queue.items.length}
          {queue.error ? ` · ${queue.error}` : t(" · 跨页面继续播放")}
        </small>
      </div>
      <div className="now-playing-controls">
        <button
          type="button"
          className="transport-button"
          aria-label={t("上一首")}
          title={t("上一首")}
          onClick={() => void playbackQueue.advance(-1)}
        >
          <Icon name="previous" size={15} />
        </button>
        <button
          type="button"
          className="transport-button is-primary"
          aria-label={queue.paused ? t("继续播放") : t("暂停播放")}
          title={queue.paused ? t("继续播放") : t("暂停播放")}
          onClick={() => void playbackQueue.toggle()}
        >
          <Icon name={queue.paused ? "play" : "pause"} size={16} />
        </button>
        <button
          type="button"
          className="transport-button"
          aria-label={t("下一首")}
          title={t("下一首")}
          onClick={() => void playbackQueue.advance(1)}
        >
          <Icon name="next" size={15} />
        </button>
        <button
          type="button"
          className="transport-button"
          aria-label={t("停止队列")}
          title={t("停止队列")}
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
          <span>{t("连续播放")}</span>
        </label>
      </div>
    </section>
  );
}
