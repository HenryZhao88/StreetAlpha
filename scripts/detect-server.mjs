// Vite dev middleware: fetches a live NYC DOT camera still, counts the people in it,
// and returns the frame with boxes. Detection runs here so the browser does not have
// to download a model, and because the camera host sends no CORS headers.
import { RawImage, pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;

const MODEL = 'Xenova/detr-resnet-50';
const THRESHOLD = 0.5;

let detectorPromise = null;
const getDetector = () => (detectorPromise ??= pipeline('object-detection', MODEL));

export function detectApi() {
  return {
    name: 'streetalpha-detect-api',
    configureServer(server) {
      server.middlewares.use('/api/detect', async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const id = url.searchParams.get('camera');
        const send = (code, body) => {
          res.statusCode = code;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (!id) return send(400, { error: 'camera is required' });

        try {
          const upstream = await fetch(`https://webcams.nyctmc.org/api/cameras/${id}/image`);
          if (!upstream.ok) return send(502, { error: `camera returned ${upstream.status}` });
          const bytes = Buffer.from(await upstream.arrayBuffer());
          if (bytes.length < 2000) return send(502, { error: 'camera sent no usable frame' });

          const detector = await getDetector();
          const image = await RawImage.fromBlob(new Blob([bytes], { type: 'image/jpeg' }));
          const found = await detector(image, { threshold: THRESHOLD });
          const people = found.filter((o) => o.label === 'person');

          send(200, {
            at: new Date().toISOString(),
            width: image.width,
            height: image.height,
            people: people.length,
            model: MODEL,
            threshold: THRESHOLD,
            image: `data:image/jpeg;base64,${bytes.toString('base64')}`,
            boxes: people.map((p) => ({
              score: Number(p.score.toFixed(3)),
              xmin: Math.round(p.box.xmin),
              ymin: Math.round(p.box.ymin),
              xmax: Math.round(p.box.xmax),
              ymax: Math.round(p.box.ymax),
            })),
          });
        } catch (err) {
          send(500, { error: err.message });
        }
      });
    },
  };
}
