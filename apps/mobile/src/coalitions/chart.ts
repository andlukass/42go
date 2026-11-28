import type { CoalitionScoreHistory } from "../home/coalition-data.ts";

export function scoreBounds(series: CoalitionScoreHistory[]) {
  let start = Infinity,
    end = -Infinity,
    low = 0,
    high = 0;
  for (const item of series)
    for (const [time, score] of item.data) {
      start = Math.min(start, time);
      end = Math.max(end, time);
      low = Math.min(low, score);
      high = Math.max(high, score);
    }
  if (!Number.isFinite(start)) return null;
  const raw = Math.max(high - low, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((n) => n * power >= raw) ?? 10) * power;
  return {
    start,
    end: Math.max(end, start + 1),
    min: Math.floor(low / step) * step,
    max: Math.max(step, Math.ceil(high / step) * step),
    step,
  };
}

export function scoreAt(data: [number, number][], time: number) {
  let low = 0,
    high = data.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (data[middle][0] <= time) low = middle + 1;
    else high = middle;
  }
  return low > 0 ? data[low - 1] : undefined;
}
