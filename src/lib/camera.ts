import cameraRaw from '../data/camera.json';
import camerasRaw from '../data/cameras.json';

export type CameraMeta = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  observationId: string | null;
  priority: boolean;
};

export type Box = { score: number; xmin: number; ymin: number; xmax: number; ymax: number };

export type CameraFrame = {
  camera: string;
  file: string;
  at: string;
  people: number;
  saturated?: boolean;
  lowLight?: boolean;
  fixedObjects?: number;
  boxes: Box[];
};

export type CameraStats = {
  samples: number;
  unavailable: number;
  dark?: number;
  mean: number;
  median: number;
  max: number;
  from: string;
  to: string;
};

export type Sample = { t: string; cam: string; n: number | null; w?: number; sat?: number; dark?: number; fx?: number; s: number | null };
export type HourBucket = { hour: string; samples: number; mean: number; max: number };

export type CameraDetail = { samples: Sample[]; hourly: HourBucket[]; stats: CameraStats | null };

const catalogue = camerasRaw as unknown as { retrieved: string; cameras: CameraMeta[] };

export const cameras = catalogue.cameras;
export const cameraById = new Map(cameras.map((c) => [c.id, c]));
export const camerasRetrieved = catalogue.retrieved;

/** Bundled snapshot, used when the collector is not running. */
export const camera = cameraRaw as unknown as {
  source: {
    name: string;
    publisher: string;
    url: string;
    model: string;
    threshold: number;
    intervalSeconds: number;
    sweepSeconds: number;
    measures: string;
    limits: string;
    capturedFrom: string | null;
    capturedTo: string | null;
    retrieved: string;
  };
  frames: CameraFrame[];
  summary: Record<string, { last: { t: string; n: number | null } | null; stats: CameraStats | null }>;
  detail: Record<string, CameraDetail>;
  reliability: Reliability | null;
};

export const frameFor = (id: string) => camera.frames.find((f) => f.camera === id) ?? null;
export const camerasForObservation = (obsId: string) =>
  cameras.filter((c) => c.observationId === obsId);

export type Reliability = {
  computedAt: string;
  hoursOfData: number;
  note: string;
  cameras: Record<string, { agreement: number | null; hours: number; verdict: string }>;
};

export type LiveSummary = {
  status: {
    startedAt: string;
    lastCycleAt: string;
    lastSweepAt: string | null;
    lastSweepSeconds: number | null;
    cycles: number;
    sweeps: number;
    failures: number;
    intervalSeconds: number;
    sweepSeconds: number;
    model: string;
    threshold: number;
    cameras: number;
    ageSeconds: number;
    heartbeatAgeSeconds: number | null;
    sweeping: boolean;
    sweepProgress: { done: number; target: number } | null;
    stale: boolean;
  };
  cameras: Record<string, { last: { t: string; n: number | null } | null; stats: CameraStats | null }>;
  reliability: Reliability | null;
};

export async function fetchLiveSummary(): Promise<LiveSummary | null> {
  try {
    const res = await fetch('/api/camera-live', { cache: 'no-store' });
    if (res.status !== 200) return null;
    return (await res.json()) as LiveSummary;
  } catch {
    return null;
  }
}

/** The most recent frame the collector kept for a camera, if it is still on disk. */
export async function fetchLatestFrame(id: string): Promise<CameraFrame | null> {
  try {
    const res = await fetch(`/camera-frames/${id}-latest.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const meta = (await res.json()) as Omit<CameraFrame, 'file'>;
    return { ...meta, file: `camera-frames/${id}-latest.jpg` };
  } catch {
    return null;
  }
}

export type FlowRecord = {
  at: string;
  people: number;
  fixed: number;
  fleeting: number;
  frames: number;
  seconds: number;
  perMinute: number | null;
  perFrameMedian: number;
};

export type Flow = { latest: FlowRecord; history: FlowRecord[] };

/** Tracked flow, available for the corridor cameras the collector follows closely. */
export async function fetchCameraFlow(id: string): Promise<Flow | null> {
  try {
    const res = await fetch(`/api/camera-flow?camera=${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.status !== 200) return null;
    return (await res.json()) as Flow;
  } catch {
    return null;
  }
}

export async function fetchCameraDetail(id: string): Promise<CameraDetail | null> {
  try {
    const res = await fetch(`/api/camera-detail?camera=${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.status !== 200) return null;
    return (await res.json()) as CameraDetail;
  } catch {
    return null;
  }
}
