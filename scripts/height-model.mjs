// How tall should a person be, here, in this part of the picture?
//
// This is the standard trick for a fixed surveillance camera. The ground is a plane, so
// a person standing further away appears higher up the frame and smaller, and pixel
// height falls off predictably with image row. Once you know that relationship for a
// camera you can throw out boxes that are the wrong size for where they are: a bollard
// too short for its row, half a person, or a rider merged with their bike.
//
// See "Mean Height Aided Post-Processing for Pedestrian Detection" (arXiv:2408.13646),
// which uses the same idea to suppress detections that disagree with the expected
// height at their position.
//
// We learn it rather than measure it: bin detections by image row, take the median
// height in each bin so a pile of duplicates cannot drag the fit, and fit a line
// through the bin medians.

const BINS = 8;
const MIN_PER_BIN = 6;
const MIN_BINS = 3;
const MIN_SAMPLES = 60;
// A box may be this much shorter or taller than expected before we disbelieve it.
// Deliberately wide. Measured ratios of observed to expected height run from about 0.7
// to 2.2 on a real camera, so a tight band would throw away real people. This only
// catches clear outliers: a fragment of a person, or a box stretched over a rider and
// their bike.
export const TOO_SHORT = 0.6;
export const TOO_TALL = 1.7;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Adds a frame's boxes to a camera's height record. */
export function observe(record, boxes, frameHeight) {
  for (const b of boxes) {
    const row = Math.min(BINS - 1, Math.floor((((b.ymin + b.ymax) / 2) / frameHeight) * BINS));
    (record[row] ??= []).push(b.ymax - b.ymin);
    // Keep the record bounded; recent shape matters more than ancient history.
    if (record[row].length > 400) record[row].splice(0, record[row].length - 400);
  }
  return record;
}

export function totalSamples(record) {
  return Object.values(record).reduce((n, v) => n + v.length, 0);
}

/**
 * Fits expected height against image row.
 * Returns null until there is enough spread to be worth trusting.
 */
export function fitHeights(record, frameHeight) {
  const points = [];
  for (const [row, heights] of Object.entries(record)) {
    if (heights.length < MIN_PER_BIN) continue;
    const y = ((Number(row) + 0.5) / BINS) * frameHeight;
    points.push({ y, h: median(heights), n: heights.length });
  }
  if (points.length < MIN_BINS || totalSamples(record) < MIN_SAMPLES) return null;

  // Weighted least squares through the bin medians.
  let sw = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    const w = p.n;
    sw += w;
    sx += w * p.y;
    sy += w * p.h;
    sxx += w * p.y * p.y;
    sxy += w * p.y * p.h;
  }
  const denom = sw * sxx - sx * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const slope = (sw * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / sw;
  // Further away must not appear taller; a fit saying otherwise is not perspective.
  if (slope < 0) return null;
  return { slope, intercept, bins: points.length, samples: totalSamples(record) };
}

export const expectedHeight = (model, yCentre) =>
  Math.max(3, model.intercept + model.slope * yCentre);

/** Is this box a sensible size for where it sits in the frame? */
export function plausibleHeight(model, box) {
  if (!model) return true;
  const h = box.ymax - box.ymin;
  const expected = expectedHeight(model, (box.ymin + box.ymax) / 2);
  return h >= expected * TOO_SHORT && h <= expected * TOO_TALL;
}
