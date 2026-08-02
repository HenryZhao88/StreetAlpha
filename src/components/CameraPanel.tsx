import { useEffect, useMemo, useState } from 'react';
import { Chart } from './Chart';
import { num, shortDate } from '../lib/format';
import { camera, fetchCameraDetail, fetchCameraFlow, fetchLatestFrame, frameFor } from '../lib/camera';
import { observationById } from '../lib/data';
import { WINDOWS } from '../lib/profiles';
import { useDetectApi } from '../lib/useDetectApi';
import type { CameraDetail, CameraFrame, CameraMeta, Flow, LiveSummary } from '../lib/camera';

type LiveFrame = {
  at: string;
  width: number;
  height: number;
  people: number;
  whole: number;
  saturated: boolean;
  lowLight: boolean;
  fixedObjects: number;
  image: string;
  model: string;
  threshold: number;
  boxes: { score: number; xmin: number; ymin: number; xmax: number; ymax: number }[];
};

const clockOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function CameraPanel({
  cam,
  collector,
  onBack,
}: {
  cam: CameraMeta;
  collector: LiveSummary | null | undefined;
  onBack: () => void;
}) {
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [busy, setBusy] = useState(false);
  const canCount = useDetectApi();
  const [error, setError] = useState<string | null>(null);

  const [detail, setDetail] = useState<CameraDetail | null>(null);
  const [grain, setGrain] = useState<'samples' | 'hourly'>('samples');
  const [showBoxes, setShowBoxes] = useState(true);
  const [collected, setCollected] = useState<CameraFrame | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const judgement =
    (collector?.reliability ?? camera.reliability)?.cameras?.[cam.id] ?? null;
  // The collector keeps a frame for every camera; the bundle only ships a handful.
  const bundled = collected ?? frameFor(cam.id);

  // Ask the collector first; fall back to whatever shipped in the bundle.
  useEffect(() => {
    let stop = false;
    setCollected(null);
    fetchLatestFrame(cam.id).then((f) => {
      if (!stop && f) setCollected(f);
    });
    setFlow(null);
    fetchCameraFlow(cam.id).then((f) => {
      if (!stop && f?.latest) setFlow(f);
    });
    setDetail(camera.detail[cam.id] ?? null);
    fetchCameraDetail(cam.id).then((d) => {
      if (!stop && d) setDetail(d);
    });
    return () => {
      stop = true;
    };
  }, [cam.id]);

  const stats = detail?.stats ?? null;
  const series = useMemo(() => {
    if (!detail) return [];
    return grain === 'hourly'
      ? detail.hourly.map((h) => ({ label: `${h.hour.slice(11)}:00`, value: h.mean }))
      : detail.samples.map((s) => ({ label: clockOf(s.t), value: s.n }));
  }, [detail, grain]);

  useEffect(() => {
    setFrame(null);
    setError(null);
  }, [cam.id]);

  const refresh = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/detect?camera=${encodeURIComponent(cam.id)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `request failed with ${res.status}`);
      setFrame(body as LiveFrame);
    } catch (err) {
      setError(
        `Live detection is not available: ${(err as Error).message}. The frame below is the one bundled with the app.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const shown = frame
    ? {
        src: frame.image,
        boxes: frame.boxes,
        people: frame.people,
        saturated: frame.saturated,
        lowLight: frame.lowLight,
        fixedObjects: frame.fixedObjects,
        threshold: frame.threshold,
        at: frame.at,
        w: frame.width,
        h: frame.height,
      }
    : bundled
      ? {
          src: `/${bundled.file}`,
          boxes: bundled.boxes,
          people: bundled.people,
          saturated: Boolean(bundled.saturated),
          lowLight: Boolean(bundled.lowLight),
          fixedObjects: bundled.fixedObjects ?? 0,
          threshold: camera.source.threshold,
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
        NYC DOT traffic camera. Counts activity at this junction, not along a block.
      </p>
      <span className="chip calc">Junction activity, counted by a model</span>
      {judgement && judgement.agreement !== null && judgement.agreement < 0.3 && (
        <p className="cam-warn" style={{ marginTop: 12 }}>
          This camera does not appear to be counting pedestrians. Its readings do not follow the daily
          rhythm the rest of Manhattan shows, scoring {judgement.agreement.toFixed(2)} where a busy
          pavement scores above 0.9. Cameras pointed at a motorway, a bridge deck or a line of
          bollards produce numbers like this: the model reads fixed objects as people and no
          confidence threshold separates them. Treat the count here as unusable.
        </p>
      )}

      {canCount ? (
        <div className="controls" style={{ marginTop: 14 }}>
          <button className="btn" onClick={refresh} disabled={busy}>
            {busy ? 'Counting...' : 'Grab a live frame and count'}
          </button>
          {frame && <span className="muted">Counted just now at {clockOf(frame.at)}</span>}
        </div>
      ) : (
        canCount === false && (
          <p className="muted" style={{ marginTop: 14 }}>
            Counting a fresh frame is not available in this copy of the app. Everything below
            was counted earlier and saved.
          </p>
        )
      )}
      {error && <p className="cam-warn">{error}</p>}

      {shown ? (
        <>
          <div
            className="cam-frame"
            onClick={() => setShowBoxes((v) => !v)}
            title={showBoxes ? 'Click to see the frame without boxes' : 'Click to put the boxes back'}
          >
            <img src={shown.src} alt={`Traffic camera at ${cam.name}`} />
            {showBoxes && (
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
            )}
            <span className="cam-count">
              {shown.saturated ? `at least ${shown.people}` : shown.people} people
            </span>
            <button
              type="button"
              className="cam-toggle"
              onClick={(e) => {
                e.stopPropagation();
                setShowBoxes((v) => !v);
              }}
            >
              {showBoxes ? 'Hide boxes' : 'Show boxes'}
            </button>
          </div>
          <p className="calc-note">
            {frame ? 'Live frame' : collected ? 'Most recent frame the collector kept' : 'Bundled frame'} from {shortDate(shown.at.slice(0, 10))} at{' '}
            {clockOf(shown.at)}. Each box is one person the model found above a confidence of{' '}
            {shown.threshold}, tall enough and narrow enough to be a standing person. Nothing else
            about the frame is kept. Click the picture to compare it against the frame as it came
            from the camera.
          </p>
          {shown.fixedObjects > 0 && (
            <p className="calc-note">
              {shown.fixedObjects} detection{shown.fixedObjects === 1 ? '' : 's'} on this frame sat
              exactly where this camera has produced one all day, so {shown.fixedObjects === 1 ? 'it was' : 'they were'}{' '}
              treated as a fixed object rather than a person and left out of the count.
            </p>
          )}
          {shown.lowLight && (
            <p className="cam-warn">
              This frame is too dark to count reliably, so treat the number as indicative only. In the
              dark a person and a bollard are both a narrow smudge a few pixels wide. We measured it:
              real people in night frames score between 0.47 and 0.60 while street furniture scores up
              to 0.92, so confidence cannot tell them apart, and the frame is too noisy for movement
              to separate them either. Daylight frames are a different matter.
            </p>
          )}
          {shown.saturated && (
            <p className="cam-warn">
              This frame is crowded enough that the count is a floor, not a total. Splitting the frame
              into tiles kept finding more people, which means some are still missed. At this
              resolution a person far down the block is a few pixels tall and cannot be counted.
            </p>
          )}
        </>
      ) : (
        <p className="none">No frame has been captured for this camera yet.</p>
      )}

      {flow && (
        <>
          <h3 className="section-title">People through this junction</h3>
          <div className="verdict">
            <div>
              <span className="k">Per minute</span>
              <span className="v">{num(flow.latest.perMinute)}</span>
            </div>
            <div>
              <span className="k">Followed</span>
              <span className="v">{num(flow.latest.people)}</span>
            </div>
            <div>
              <span className="k">Fixed objects</span>
              <span className="v">{num(flow.latest.fixed)}</span>
            </div>
          </div>
          <p className="calc-note">
            Counted by following people through {flow.latest.frames} frames over{' '}
            {flow.latest.seconds} seconds and counting each one once, however many boxes they drew.
            Anything that did not move across the whole burst was treated as a fixed object and left
            out: {flow.latest.fixed} here, plus {flow.latest.fleeting} detections too brief to
            believe. This is how pedestrians are properly counted, and it is only run on the corridor
            cameras because it costs half a minute of watching each.
          </p>
          {(() => {
            const obs = cam.observationId ? observationById.get(cam.observationId) : null;
            const sat = WINDOWS.find((w) => w.id === 'sat');
            const counted = obs?.latest?.md;
            if (!obs || !sat || counted === null || counted === undefined) return null;
            const dotPerMinute = counted / (sat.hours * 60);
            return (
              <p className="calc-note">
                Nearby, NYC DOT counted {num(counted)} people on {obs.street} between{' '}
                {obs.fromStreet} and {obs.toStreet} across {sat.clock.toLowerCase()} on a Saturday,
                or {dotPerMinute.toFixed(0)} a minute. That is one screenline on one pavement
                mid-block; this is a whole junction. The two are not comparable and the storefront
                figures use theirs.
              </p>
            );
          })()}
          {flow.history.length > 2 && (
            <Chart
              data={flow.history.map((h) => ({ label: clockOf(h.at), value: h.perMinute }))}
              kind="line"
              height={150}
            />
          )}
        </>
      )}

      <h3 className="section-title">People per frame</h3>
      <p className={collector && !collector.status.stale ? 'collector on' : 'collector off'}>
        {!collector
          ? 'Collector has never run here, so this is the snapshot bundled with the app. Start it with npm run collect:bg.'
          : collector.status.stale
            ? `Collector is stopped. These are its last samples, ending ${clockOf(collector.status.lastCycleAt)}. Restart it with npm run collect:bg.`
            : `Collector running. ${collector.status.cycles} cycles, last sample ${collector.status.ageSeconds}s ago, one every ${collector.status.intervalSeconds}s.`}
      </p>
      {series.length > 1 ? (
        <>
          <div className="controls">
            <div className="seg-small">
              <button className={grain === 'samples' ? 'active' : ''} onClick={() => setGrain('samples')}>
                Recent frames
              </button>
              <button className={grain === 'hourly' ? 'active' : ''} onClick={() => setGrain('hourly')}>
                Hour by hour
              </button>
            </div>
          </div>
          <Chart data={series} kind="line" height={170} />
          <p className="calc-note">
            {grain === 'hourly'
              ? 'Average people per frame in each hour the collector has covered.'
              : `One reading per sweep. ${cam.priority ? 'Corridor cameras are sampled every minute.' : 'Every Manhattan camera is swept on a longer cycle.'}`}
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
          {typeof stats.dark === 'number' && stats.dark > 0 && (
            <>
              <dt>From dark frames</dt>
              <dd className="text">
                {num(stats.dark)} of {num(stats.samples)}, counted less reliably
              </dd>
            </>
          )}
          {stats.unavailable > 0 && (
            <>
              <dt>Frames unavailable</dt>
              <dd>{num(stats.unavailable)}</dd>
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
