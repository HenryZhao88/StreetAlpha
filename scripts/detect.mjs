// Shared people counter, used by the collector and by the live count endpoint.
//
// A 352x240 frame puts distant pedestrians a few pixels tall, and the detector runs
// out of object slots on a busy frame before it runs out of people. Slicing the frame
// into overlapping tiles gives every tile its own budget, which finds noticeably more
// of a crowd. It does not find all of one: see `saturated`.
import { RawImage } from '@huggingface/transformers';
import { applyMask } from './static-mask.mjs';
import { plausibleHeight } from './height-model.mjs';

export const MODEL = 'Xenova/detr-resnet-50';
export const THRESHOLD = Number(process.env.THRESHOLD ?? 0.55);

// A dark, rainy frame makes the model confident about people that are not there: it
// boxes parked cars, bollards and lens flare. Two cheap sanity checks throw most of
// that out. A standing person seen from a traffic camera is taller than they are wide,
// and they are neither a couple of pixels tall nor most of the frame.
const MIN_ASPECT = 1.2;
const MIN_HEIGHT = 5;
const MAX_HEIGHT_FRACTION = 0.7;

/** Mean brightness, 0 to 255. A dark frame is one the model should not be trusted on. */
function meanBrightness(image) {
  const d = image.data;
  const step = image.channels * 7; // sample, no need to walk every pixel
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 2 < d.length; i += step) {
    sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    n += 1;
  }
  return n ? sum / n : 0;
}

const DARK_BELOW = 60;

function plausiblePerson(box, frameHeight) {
  const h = box.ymax - box.ymin;
  const w = Math.max(1, box.xmax - box.xmin);
  return h / w >= MIN_ASPECT && h >= MIN_HEIGHT && h <= frameHeight * MAX_HEIGHT_FRACTION;
}
const TILES = Number(process.env.TILES ?? 2);
const OVERLAP = 0.2;
const NMS_IOU = 0.55;
// The model often draws both a torso box and a whole body box on one person. Their
// overlap is too small for plain suppression to notice, so a single person can be
// counted three or four times. Measured on a Central Park frame: 51 detections became
// 30 once boxes largely sitting inside a better one were folded in.
const NMS_CONTAINMENT = 0.6;
// Even that leaves clusters: four boxes on a pair of people, each overlapping the next
// too little to be suppressed. Measured on such a cluster, boxes belonging to the same
// person sat 0.4 to 0.9 box widths apart while genuinely separate people were 2.1 widths
// apart or more. Two people cannot stand with their centres half a body width apart, so
// boxes that close are treated as one person.
const SAME_PERSON_WIDTHS = 0.8;
const SAME_PERSON_HEIGHTS = 0.5;

// The model's processor resizes every input to 800px on the short edge. These frames
// are 240px tall, so that upscales them by more than three times, which costs a lot of
// compute and finds fewer people than feeding the pixels as they are. Measured on six
// cameras: native is about eleven times faster and finds roughly twice as many people.
function useNativeSize(detector, image) {
  detector.processor.image_processor.size = {
    shortest_edge: Math.min(image.width, image.height),
    longest_edge: Math.max(image.width, image.height),
  };
}

function iou(a, b) {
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

/** How much of the smaller box lies inside the larger one. */
function containment(a, b) {
  const x1 = Math.max(a.xmin, b.xmin);
  const y1 = Math.max(a.ymin, b.ymin);
  const x2 = Math.min(a.xmax, b.xmax);
  const y2 = Math.min(a.ymax, b.ymax);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const areaA = (a.xmax - a.xmin) * (a.ymax - a.ymin);
  const areaB = (b.xmax - b.xmin) * (b.ymax - b.ymin);
  return inter / Math.min(areaA, areaB);
}

/** Are these two boxes too close together to be different people? */
function samePerson(a, b) {
  const width = ((a.xmax - a.xmin) + (b.xmax - b.xmin)) / 2;
  const height = ((a.ymax - a.ymin) + (b.ymax - b.ymin)) / 2;
  const dx = Math.abs((a.xmin + a.xmax) / 2 - (b.xmin + b.xmax) / 2);
  const dy = Math.abs((a.ymin + a.ymax) / 2 - (b.ymin + b.ymax) / 2);
  return dx < width * SAME_PERSON_WIDTHS && dy < height * SAME_PERSON_HEIGHTS;
}

function nms(boxes) {
  const kept = [];
  for (const b of [...boxes].sort((x, y) => y.score - x.score)) {
    if (!kept.some((k) => iou(k, b) > NMS_IOU || containment(k, b) >= NMS_CONTAINMENT || samePerson(k, b))) {
      kept.push(b);
    }
  }
  return kept;
}

async function people(detector, image, offsetX = 0, offsetY = 0, scale = 1) {
  useNativeSize(detector, image);
  const out = await detector(image, { threshold: THRESHOLD });
  return out
    .filter((o) => o.label === 'person')
    .map((o) => ({
      score: Number(o.score.toFixed(3)),
      xmin: Math.round(o.box.xmin / scale + offsetX),
      ymin: Math.round(o.box.ymin / scale + offsetY),
      xmax: Math.round(o.box.xmax / scale + offsetX),
      ymax: Math.round(o.box.ymax / scale + offsetY),
    }));
}

/**
 * Counts people in a JPEG buffer.
 * Returns the merged boxes, the whole-frame count for comparison, and whether the
 * scene looks too dense to have been counted fully.
 */
export async function countPeople(detector, bytes, { tile = true, mask = null, heights = null } = {}) {
  const image = await RawImage.fromBlob(new Blob([bytes], { type: 'image/jpeg' }));
  const whole = await people(detector, image);
  if (!tile) {
    const merged = nms(whole.filter((b) => plausiblePerson(b, image.height)));
    const brightness = Math.round(meanBrightness(image));
    const { kept, removed } = applyMask(merged, mask);
    return {
      boxes: kept,
      raw: merged,
      fixedObjects: removed,
      whole: kept.length,
      saturated: false,
      lowLight: brightness < DARK_BELOW,
      brightness,
      width: image.width,
      height: image.height,
    };
  }

  const all = [...whole];
  const tw = image.width / TILES;
  const th = image.height / TILES;
  for (let r = 0; r < TILES; r += 1) {
    for (let c = 0; c < TILES; c += 1) {
      const x1 = Math.max(0, Math.round(c * tw - tw * OVERLAP));
      const y1 = Math.max(0, Math.round(r * th - th * OVERLAP));
      const x2 = Math.min(image.width, Math.round((c + 1) * tw + tw * OVERLAP));
      const y2 = Math.min(image.height, Math.round((r + 1) * th + th * OVERLAP));
      const cropped = await image.clone().crop([x1, y1, x2 - 1, y2 - 1]);
      all.push(...(await people(detector, cropped, x1, y1)));
    }
  }

  const raw = nms(all.filter((b) => plausiblePerson(b, image.height)));
  const { kept: boxes, removed: fixedObjects } = applyMask(raw, mask);
  const wholeRaw = nms(whole.filter((b) => plausiblePerson(b, image.height)));
  const wholeCount = applyMask(wholeRaw, mask).kept.length;
  // If looking closer keeps finding more people, we have not found them all.
  const saturated = boxes.length >= 20 && boxes.length > wholeCount * 1.25;
  const brightness = Math.round(meanBrightness(image));
  return {
    boxes,
    raw,
    fixedObjects,
    whole: wholeCount,
    saturated,
    lowLight: brightness < DARK_BELOW,
    brightness,
    width: image.width,
    height: image.height,
  };
}

/** Exposed so the merging rules can be tested without running a model. */
export const mergeForTest = (boxes) => nms(boxes);
