import { useEffect, useMemo, useState } from 'react';
import { Chart } from './Chart';
import { num, shortDate } from '../lib/format';
import { camera, cameraStats, frameFor, observationsFor } from '../lib/camera';
import type { CameraMeta } from '../lib/camera';

type Live = {
  at: string;
  width: number;
  height: number;
  people: number;
  image: string;
  model: string;
  threshold: number;
  boxes: { score: number; xmin: number; ymin: number; xmax: number; ymax: number }[];
};

const clockOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function CameraPanel({ cam, onBack }: { cam: CameraMeta; onBack: () => void }) {
  const [live, setLive] = useState<Live | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bundled = frameFor(cam.id);
  const stats = useMemo(() => cameraStats(cam.id), [cam.id]);
  const series = useMemo(
    () => observationsFor(cam.id).map((o) => ({ label: clockOf(o.at), value: o.people })),
    [cam.id],
  );

  useEffect(() => {
    setLive(null);
    setError(null);
  }, [cam.id]);

  const refresh = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/detect?camera=${encodeURIComponent(cam.id)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `request failed with ${res.status}`);
      setLive(body as Live);
    } catch (err) {
      setError(
        `Live detection is not available: ${(err as Error).message}. The frame below is the one bundled with the app.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const shown = live
    ? { src: live.image, boxes: live.boxes, people: live.people, at: live.at, w: live.width, h: live.height }
    : bundled
      ? {
          src: `/${bundled.file}`,
          boxes: bundled.boxes.map((b) => ({ score: b.score, ...b.box })),
          people: bundled.people,
          at: bundled.at,
          w: 352,
          h: 240,
        }
      : null;

  return (
    <div className="detail">
      <button className="back" onClick={onBack}>
        Back
      </button>
      <h2>{cam.name}</h2>
      <p className="sub">
        NYC DOT traffic camera. People counted in the frame by StreetAlpha.
      </p>
      <span className="chip calc">Camera-derived, counted by a model</span>

      <div className="controls" style={{ marginTop: 14 }}>
        <button className="btn" onClick={refresh} disabled={busy}>
          {busy ? 'Counting...' : 'Grab a live frame and count'}
        </button>
        {live && <span className="muted">Counted just now at {clockOf(live.at)}</span>}
      </div>
      {error && <p className="cam-warn">{error}</p>}

      {shown ? (
        <>
          <div className="cam-frame">
            <img src={shown.src} alt={`Traffic camera at ${cam.name}`} />
            <svg viewBox={`0 0 ${shown.w} ${shown.h}`} preserveAspectRatio="none">
              {shown.boxes.map((b, i) => (
                <rect
                  key={i}
                  x={b.xmin}
                  y={b.ymin}
                  width={Math.max(1, b.xmax - b.xmin)}
                  height={Math.max(1, b.ymax - b.ymin)}
                />
              ))}
            </svg>
            <span className="cam-count">{shown.people} people</span>
          </div>
          <p className="calc-note">
            {live ? 'Live frame' : 'Bundled frame'} from {shortDate(shown.at.slice(0, 10))} at{' '}
            {clockOf(shown.at)}. Each box is one person the model found above a confidence of{' '}
            {camera.source.threshold}. Nothing else about the frame is kept.
          </p>
        </>
      ) : (
        <p className="none">No frame has been captured for this camera yet.</p>
      )}

      <h3 className="section-title">People per frame, sampled</h3>
      {series.length > 1 ? (
        <>
          <Chart data={series} kind="line" height={170} />
          <p className="calc-note">
            One sample every {camera.source.intervalSeconds} seconds while the collector was running.
          </p>
        </>
      ) : (
        <p className="none">Not enough samples yet to draw a series.</p>
      )}

      {stats && (
        <dl className="kv">
          <dt>Samples</dt>
          <dd>{num(stats.samples)}</dd>
          <dt>Typical frame</dt>
          <dd>{num(stats.median)} people</dd>
          <dt>Busiest frame</dt>
          <dd>{num(stats.max)} people</dd>
          <dt>Sampled between</dt>
          <dd className="text">
            {clockOf(stats.from)} and {clockOf(stats.to)}
          </dd>
          {stats.missed > 0 && (
            <>
              <dt>Frames unavailable</dt>
              <dd>{num(stats.missed)}</dd>
            </>
          )}
        </dl>
      )}

      <h3 className="section-title">What this number is</h3>
      <p className="muted">{camera.source.measures}</p>
      <p className="calc-note">{camera.source.limits}</p>
      <p className="calc-note">
        Model {camera.source.model}, confidence threshold {camera.source.threshold}. Stills from{' '}
        <a href={camera.source.url} target="_blank" rel="noreferrer">
          NYC DOT traffic cameras
        </a>
        . We count people and nothing else: no faces, no identities, no demographics, no vehicles or
        plates, and no attempt to follow anyone between frames or between cameras.
      </p>
    </div>
  );
}
