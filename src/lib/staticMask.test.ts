import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module shared with the collector
import { MIN_GAP_MS, applyMask, buildMask, remember } from '../../scripts/static-mask.mjs';

const box = (x: number, y: number, w = 6, h = 14) => ({ xmin: x, ymin: y, xmax: x + w, ymax: y + h });
const frames = (sets: ReturnType<typeof box>[][]) => {
  const history: unknown[] = [];
  sets.forEach((boxes, i) => remember(history, boxes, i * MIN_GAP_MS * 2));
  return history;
};

describe('fixed object masking', () => {
  it('learns a spot that keeps producing a detection', () => {
    const pole = box(100, 100);
    const mask = buildMask(frames([[pole], [pole], [pole], [pole], [pole]]));
    expect(mask).toHaveLength(1);
    expect(applyMask([pole], mask).kept).toHaveLength(0);
  });

  it('leaves people who move alone', () => {
    const mask = buildMask(
      frames([[box(10, 10)], [box(60, 40)], [box(120, 80)], [box(200, 30)], [box(260, 120)]]),
    );
    expect(mask).toHaveLength(0);
  });

  it('keeps a real person standing beside a pole', () => {
    const pole = box(100, 100);
    const mask = buildMask(frames([[pole], [pole], [pole], [pole], [pole]]));
    const person = box(180, 100);
    const { kept, removed } = applyMask([pole, person], mask);
    expect(removed).toBe(1);
    expect(kept).toEqual([person]);
  });

  it('refuses to mask anything until there is enough spaced evidence', () => {
    const pole = box(100, 100);
    expect(buildMask(frames([[pole], [pole]]))).toHaveLength(0);
  });

  it('ignores frames taken too close together, so a burst cannot create a mask', () => {
    const pole = box(100, 100);
    const history: unknown[] = [];
    for (let i = 0; i < 20; i += 1) remember(history, [pole], i * 1000);
    expect(history).toHaveLength(1);
    expect(buildMask(history)).toHaveLength(0);
  });

  it('does nothing when there is no mask', () => {
    const boxes = [box(10, 10), box(50, 50)];
    expect(applyMask(boxes, []).kept).toHaveLength(2);
    expect(applyMask(boxes, null).removed).toBe(0);
  });
});

describe('counting one person once', () => {
  it('counts at a bar low enough to keep quiet detections', async () => {
    // @ts-expect-error plain JS module shared with the collector
    const { THRESHOLD } = await import('../../scripts/detect.mjs');
    expect(THRESHOLD).toBeLessThan(0.7);
    expect(THRESHOLD).toBeGreaterThan(0.4);
  });

  it('merges boxes whose centres are closer than people can stand', async () => {
    // @ts-expect-error plain JS module shared with the collector
    const { mergeForTest } = await import('../../scripts/detect.mjs');
    const person = { score: 0.9, xmin: 100, ymin: 100, xmax: 110, ymax: 124 };
    const duplicate = { score: 0.7, xmin: 103, ymin: 104, xmax: 112, ymax: 126 };
    expect(mergeForTest([person, duplicate])).toHaveLength(1);
  });

  it('keeps two people standing side by side', async () => {
    // @ts-expect-error plain JS module shared with the collector
    const { mergeForTest } = await import('../../scripts/detect.mjs');
    const left = { score: 0.9, xmin: 100, ymin: 100, xmax: 110, ymax: 124 };
    const right = { score: 0.8, xmin: 122, ymin: 100, xmax: 132, ymax: 124 };
    expect(mergeForTest([left, right])).toHaveLength(2);
  });
});
