// Follows people across a short burst of frames.
//
// Counting boxes in a single still is the wrong unit: one person can produce several
// boxes, and a bollard produces one in every frame forever. Agencies that count
// pedestrians properly track each person through video and count them once. These
// cameras serve stills, but they refresh about every two seconds, so a burst of fetches
// makes a usable, if coarse, video.
//
// Two things fall out of tracking that a single frame cannot give:
//   - anything that never moves across the burst is furniture, not a pedestrian
//   - a person seen in several frames is counted once, however many boxes they drew
//
// Association is by predicted position rather than overlap, because in two seconds a
// walking person travels further than their own width and their boxes will not overlap.

const MAX_AGE = 2; // frames a track may go unseen before it is closed
const GATE_WIDTHS = 3.5; // how far a person may plausibly move between frames
export const MIN_HITS = 2; // seen at least this many times to be believed
export const MOVE_WIDTHS = 1.0; // must travel this far to count as a pedestrian

const centre = (b) => ({ x: (b.xmin + b.xmax) / 2, y: (b.ymin + b.ymax) / 2 });
const width = (b) => Math.max(1, b.xmax - b.xmin);

function predict(track) {
  const n = track.path.length;
  if (n < 2) return track.path[n - 1];
  const a = track.path[n - 2];
  const b = track.path[n - 1];
  const steps = track.lastFrame - track.prevFrame || 1;
  return { x: b.x + (b.x - a.x) / steps, y: b.y + (b.y - a.y) / steps };
}

/**
 * @param {Array<Array<{xmin,ymin,xmax,ymax,score}>>} frames detections, one array per frame
 */
export function track(frames) {
  const tracks = [];
  let nextId = 1;

  frames.forEach((detections, frameIndex) => {
    const open = tracks.filter((t) => frameIndex - t.lastFrame <= MAX_AGE && !t.closed);
    const pairs = [];
    for (const t of open) {
      const p = predict(t);
      for (const [di, d] of detections.entries()) {
        const c = centre(d);
        const gate = Math.max(width(d), t.width) * GATE_WIDTHS;
        const dist = Math.hypot(p.x - c.x, p.y - c.y);
        if (dist <= gate) pairs.push({ t, di, dist });
      }
    }
    pairs.sort((a, b) => a.dist - b.dist);

    const usedDet = new Set();
    const usedTrack = new Set();
    for (const pair of pairs) {
      if (usedDet.has(pair.di) || usedTrack.has(pair.t.id)) continue;
      usedDet.add(pair.di);
      usedTrack.add(pair.t.id);
      const d = detections[pair.di];
      pair.t.prevFrame = pair.t.lastFrame;
      pair.t.lastFrame = frameIndex;
      pair.t.path.push(centre(d));
      pair.t.width = (pair.t.width * pair.t.hits + width(d)) / (pair.t.hits + 1);
      pair.t.hits += 1;
      pair.t.boxes.push(d);
    }

    detections.forEach((d, di) => {
      if (usedDet.has(di)) return;
      tracks.push({
        id: nextId++,
        path: [centre(d)],
        boxes: [d],
        width: width(d),
        hits: 1,
        firstFrame: frameIndex,
        prevFrame: frameIndex,
        lastFrame: frameIndex,
        closed: false,
      });
    });
  });

  return tracks.map((t) => {
    let travelled = 0;
    for (const a of t.path) {
      for (const b of t.path) travelled = Math.max(travelled, Math.hypot(a.x - b.x, a.y - b.y));
    }
    return { ...t, travelled, travelledWidths: travelled / t.width };
  });
}

/** Splits tracks into the people who walked past and the things that never moved. */
export function classify(tracks) {
  const believable = tracks.filter((t) => t.hits >= MIN_HITS);
  const people = believable.filter((t) => t.travelledWidths >= MOVE_WIDTHS);
  const fixed = believable.filter((t) => t.travelledWidths < MOVE_WIDTHS);
  return {
    people: people.length,
    fixed: fixed.length,
    fleeting: tracks.length - believable.length,
    peopleTracks: people,
    fixedTracks: fixed,
  };
}
