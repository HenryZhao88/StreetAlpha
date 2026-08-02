// Counts the people in a live NYC DOT camera still, on demand, in a Vercel function.
//
// The same job the Vite dev middleware does, moved somewhere a deployed copy can reach.
// It has to live on a server rather than in the page for two reasons: the camera host
// sends no access-control headers, so a browser can display the image but cannot read
// its pixels, and nobody should have to download a detection model to look at a map.
//
// The model is fetched from the Hugging Face CDN on a cold start and kept in /tmp, which
// is the one writable place here and survives while the instance stays warm. The
// quantized build is used, at 41MB against 159MB, because the whole function has 250MB
// to live in and a cold start should not take a minute.
import { env, pipeline } from '@huggingface/transformers';
import { MODEL, THRESHOLD, countPeople } from '../scripts/detect.mjs';

env.allowLocalModels = false;
env.cacheDir = '/tmp/models';

const CAMERA_ID = /^[a-f0-9-]{36}$/i;
const IMAGE = (id) => `https://webcams.nyctmc.org/api/cameras/${id}/image`;

// One instance serves many requests, so the model is loaded once and held.
let detectorPromise = null;
const getDetector = () =>
  (detectorPromise ??= pipeline('object-detection', MODEL, { dtype: 'q8' }).catch((err) => {
    // Let the next request try again rather than cache a failed load forever.
    detectorPromise = null;
    throw err;
  }));

export default async function handler(req, res) {
  const id = req.query?.camera;
  res.setHeader('cache-control', 'no-store');

  if (!id || !CAMERA_ID.test(id)) {
    return res.status(400).json({ error: 'camera is required' });
  }

  try {
    const upstream = await fetch(IMAGE(id));
    if (!upstream.ok) {
      return res.status(502).json({ error: `camera returned ${upstream.status}` });
    }
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.length < 2000) {
      return res.status(502).json({ error: 'camera sent no usable frame' });
    }

    // No mask and no height model here. Both are learned by the collector from a run of
    // spaced frames, and a function that wakes up per request has no such run. A count
    // from here is one frame judged on its own.
    const detector = await getDetector();
    const found = await countPeople(detector, bytes, { mask: null, heights: null });

    return res.status(200).json({
      at: new Date().toISOString(),
      width: found.width,
      height: found.height,
      people: found.boxes.length,
      whole: found.whole,
      saturated: found.saturated,
      lowLight: found.lowLight,
      brightness: found.brightness,
      model: MODEL,
      threshold: THRESHOLD,
      image: `data:image/jpeg;base64,${bytes.toString('base64')}`,
      boxes: found.boxes,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
