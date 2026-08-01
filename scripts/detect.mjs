// Shared people counter, used by the collector and by the live count endpoint.
//
// A 352x240 frame puts distant pedestrians a few pixels tall, and the detector runs
// out of object slots on a busy frame before it runs out of people. Slicing the frame
// into overlapping tiles gives every tile its own budget, which finds noticeably more
// of a crowd. It does not find all of one: see `saturated`.
import { RawImage } from '@huggingface/transformers';

export const MODEL = 'Xenova/detr-resnet-50';
export const THRESHOLD = 0.3;
const TILES = Number(process.env.TILES ?? 2);
const OVERLAP = 0.2;
const NMS_IOU = 0.55;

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

function nms(boxes) {
  const kept = [];
  for (const b of [...boxes].sort((x, y) => y.score - x.score)) {
    if (!kept.some((k) => iou(k, b) > NMS_IOU)) kept.push(b);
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
export async function countPeople(detector, bytes, { tile = true } = {}) {
  const image = await RawImage.fromBlob(new Blob([bytes], { type: 'image/jpeg' }));
  const whole = await people(detector, image);
  if (!tile) {
    const merged = nms(whole);
    return { boxes: merged, whole: merged.length, saturated: false, width: image.width, height: image.height };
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

  const boxes = nms(all);
  const wholeCount = nms(whole).length;
  // If looking closer keeps finding more people, we have not found them all.
  const saturated = boxes.length >= 20 && boxes.length > wholeCount * 1.25;
  return { boxes, whole: wholeCount, saturated, width: image.width, height: image.height };
}
