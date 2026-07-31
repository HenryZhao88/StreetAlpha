export const RAMP = ['#d9e2e0', '#a9cbc2', '#74b0a0', '#3f9280', '#0e7360'];
export const MISSING_COLOR = '#b9b4ac';

export function rampColor(value: number | null, max: number) {
  if (value === null || max <= 0) return MISSING_COLOR;
  const step = Math.min(RAMP.length - 1, Math.floor((value / max) * RAMP.length));
  return RAMP[Math.max(0, step)];
}

// Breaks for a value scale, used for the map legend and circle colors.
export function quantileBreaks(values: number[], buckets = RAMP.length) {
  const sorted = [...values].filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length < buckets) return null;
  const breaks: number[] = [];
  for (let i = 1; i < buckets; i += 1) {
    breaks.push(sorted[Math.floor((i / buckets) * sorted.length)]);
  }
  return breaks;
}
