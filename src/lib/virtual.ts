export interface VirtualRange {
  start: number;
  end: number;
  totalHeight: number;
}

export function virtualRange(
  count: number,
  rowHeight: number,
  scrollTop: number,
  viewportHeight: number,
  overscan = 6,
): VirtualRange {
  if (count <= 0 || rowHeight <= 0) {
    return { start: 0, end: 0, totalHeight: 0 };
  }
  const safeOverscan = Math.max(0, Math.floor(overscan));
  const firstVisible = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visibleRows = Math.max(1, Math.ceil(Math.max(0, viewportHeight) / rowHeight));
  const start = Math.max(0, firstVisible - safeOverscan);
  const end = Math.min(count, firstVisible + visibleRows + safeOverscan);
  return {
    start,
    end: Math.max(start, end),
    totalHeight: count * rowHeight,
  };
}

export function clampScrollTop(scrollTop: number, totalHeight: number, viewportHeight: number): number {
  return Math.max(0, Math.min(scrollTop, Math.max(0, totalHeight - viewportHeight)));
}

export function gridColumns(
  viewportWidth: number,
  minCardWidth = 190,
  gap = 10,
): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return 1;
  return Math.max(1, Math.floor((viewportWidth + gap) / (minCardWidth + gap)));
}
