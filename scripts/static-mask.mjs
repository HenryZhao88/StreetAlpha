// Street furniture that looks like a person.
//
// At 352x240 a generic detector cannot tell a standing person from a bollard, a sign
// post, a hydrant, a parking meter or a traffic cone. They are all narrow vertical
// shapes of roughly human proportions. Confidence does not separate them and neither
// does shape, because the shape is genuinely similar.
//
// What does separate them is time. A pole is in the same few pixels in every frame all
// day. A person is not. So for each camera we keep a short history of where detections
// landed, and treat a spot that keeps producing a detection as a fixed object rather
// than a stream of different people standing on the same paving slab.

/** Frames must be at least this far apart to count as independent evidence. */
export const MIN_GAP_MS = 3 * 60 * 1000;
/** How many spaced frames to remember per camera. */
export const HISTORY = 10;
// Tuned against five cameras sampled five minutes apart. At 0.7 a genuinely busy
// pavement loses nothing, which is the property that matters most: it is far worse to
// delete real people than to leave a pole in. Looser settings do catch more furniture
// but start eating real crowds, so this is deliberately the cautious end.
export const PERSISTENCE = 0.7;
/** How much a detection must overlap a known fixed spot to be discounted. */
export const MATCH_IOU = 0.3;
/** Do not mask until there is enough spaced evidence to be fair about it. */
export const MIN_FRAMES = 5;

export function iou(a, b) {
  const x1 = Math.max(a.xmin, b.xmin);
  const y1 = Math.max(a.ymin, b.ymin);
  const x2 = Math.min(a.xmax, b.xmax);
  const y2 = Math.min(a.ymax, b.ymax);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const areaA = (a.xmax - a.xmin) * (a.ymax - a.ymin);
  const areaB = (b.xmax - b.xmin) * (b.ymax - b.ymin);
  return inter / (areaA + areaB - inter);
}

/** Adds a frame's boxes to a camera's history, keeping frames spaced apart. */
export function remember(history, boxes, at = Date.now()) {
  const last = history.at(-1);
  if (last && at - last.at < MIN_GAP_MS) return history;
  history.push({ at, boxes: boxes.map((b) => ({ xmin: b.xmin, ymin: b.ymin, xmax: b.xmax, ymax: b.ymax })) });
  if (history.length > HISTORY) history.splice(0, history.length - HISTORY);
  return history;
}

/**
 * Spots that keep producing a detection across spaced frames.
 * Returns an empty list until there is enough history to judge.
 */
export function buildMask(history) {
  if (history.length < MIN_FRAMES) return [];
  const clusters = [];
  for (const frame of history) {
    for (const box of frame.boxes) {
      const hit = clusters.find((c) => iou(c.box, box) >= MATCH_IOU);
      if (hit) hit.frames.add(frame.at);
      else clusters.push({ box, frames: new Set([frame.at]) });
    }
  }
  const needed = Math.ceil(history.length * PERSISTENCE);
  return clusters.filter((c) => c.frames.size >= needed).map((c) => c.box);
}

/** Drops detections that sit on a known fixed spot. */
export function applyMask(boxes, mask) {
  if (!mask?.length) return { kept: boxes, removed: 0 };
  const kept = boxes.filter((b) => !mask.some((m) => iou(m, b) >= MATCH_IOU));
  return { kept, removed: boxes.length - kept.length };
}
