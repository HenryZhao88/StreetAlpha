import cameraRaw from '../data/camera.json';

export type CameraMeta = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  observationId: string | null;
  pilot: boolean;
};

export type CameraFrame = {
  camera: string;
  file: string;
  at: string;
  people: number;
  boxes: { score: number; box: { xmin: number; ymin: number; xmax: number; ymax: number } }[];
};

export type CameraObservation = {
  camera: string;
  at: string;
  people: number | null;
  meanScore: number | null;
};

export const camera = cameraRaw as unknown as {
  source: {
    name: string;
    publisher: string;
    url: string;
    model: string;
    threshold: number;
    intervalSeconds: number;
    measures: string;
    limits: string;
    retrieved: string;
  };
  cameras: CameraMeta[];
  frames: CameraFrame[];
  observations: CameraObservation[];
};

export const cameras = camera.cameras;
export const cameraById = new Map(cameras.map((c) => [c.id, c]));
export const frameFor = (id: string) => camera.frames.find((f) => f.camera === id) ?? null;

export const observationsFor = (id: string) =>
  camera.observations.filter((o) => o.camera === id).sort((a, b) => (a.at < b.at ? -1 : 1));

export function cameraStats(id: string) {
  const rows = observationsFor(id);
  const counted = rows.filter((r) => r.people !== null) as { at: string; people: number }[];
  if (!counted.length) return null;
  const values = counted.map((r) => r.people);
  const sorted = [...values].sort((a, b) => a - b);
  return {
    samples: counted.length,
    missed: rows.length - counted.length,
    mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    median: sorted[Math.floor(sorted.length / 2)],
    max: Math.max(...values),
    from: counted[0].at,
    to: counted.at(-1)!.at,
  };
}

/** Cameras that sit on the block of a given DOT count location. */
export const camerasForObservation = (obsId: string) =>
  cameras.filter((c) => c.observationId === obsId);

export type LiveSample = { t: string; cam: string; n: number | null; s: number | null };

export type LiveRollup = {
  status: {
    startedAt: string;
    lastCycleAt: string;
    cycles: number;
    failures: number;
    intervalSeconds: number;
    model: string;
    threshold: number;
    cameras: number;
    ageSeconds: number;
    stale: boolean;
  };
  cameras: Record<
    string,
    {
      samples: LiveSample[];
      hourly: { hour: string; samples: number; mean: number; max: number }[];
      stats: {
        samples: number;
        unavailable: number;
        mean: number;
        median: number;
        max: number;
        from: string;
        to: string;
      } | null;
    }
  >;
};

export async function fetchLiveRollup(): Promise<LiveRollup | null> {
  try {
    const res = await fetch('/api/camera-live', { cache: 'no-store' });
    if (res.status !== 200) return null;
    return (await res.json()) as LiveRollup;
  } catch {
    return null;
  }
}
