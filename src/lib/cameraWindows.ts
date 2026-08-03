import raw from '../data/camera-windows.json';
import type { WindowId } from './types';

/**
 * What the cameras measured on each blockfront, split by time of day.
 *
 * Built by scripts/build-camera-windows.mjs from every reading the collector has taken.
 * A reading is the number of people visible in one frame, so the average across a window
 * is an occupancy: how many people are in view at any moment during those hours. That is
 * the quantity the comparison divides by rent.
 */

export type CameraWindow = {
  /** People visible in a frame, averaged over the window and the cameras around it. */
  perFrame: number | null;
  /** How many cameras contributed. */
  cameras: number;
  /** How many individual readings sit behind it. */
  samples: number;
};

export type Blockfront = {
  street: string;
  windows: Record<WindowId, CameraWindow>;
  cameras: { id: string; name: string; meters: number }[];
};

export const cameraWindows = raw as unknown as {
  source: {
    name: string;
    measure: string;
    radiusMeters: number;
    windows: Record<WindowId, string>;
    readings: number;
    cameras: number;
    /** Measured on the corridor cameras by tracking people through bursts of frames. */
    flow: { perMinutePerInView: number; bursts: number; spread: [number, number] } | null;
    built: string;
  };
  blockfronts: Record<string, Blockfront>;
};

const EMPTY: CameraWindow = { perFrame: null, cameras: 0, samples: 0 };

/**
 * People passing per minute for each person standing in view.
 *
 * A frame count says how many people are in the picture; a shop cares how many go past.
 * The corridor cameras measure both, because tracking people through a burst counts each
 * one once while the same burst also gives an occupancy, so the ratio between them is
 * measured rather than guessed. Without that measurement there is no honest conversion,
 * so the app reports occupancy instead.
 */
export const PER_MINUTE_PER_IN_VIEW = cameraWindows.source.flow?.perMinutePerInView ?? null;

/** People passing during a window of this many hours, from an in-view average. */
export const passing = (perFrame: number | null, hours: number) =>
  perFrame === null || PER_MINUTE_PER_IN_VIEW === null
    ? null
    : perFrame * PER_MINUTE_PER_IN_VIEW * 60 * hours;

export const blockfrontFor = (observationId: string | null | undefined) =>
  (observationId ? cameraWindows.blockfronts[observationId] : undefined) ?? null;

export function cameraWindow(observationId: string | null | undefined, id: WindowId) {
  return blockfrontFor(observationId)?.windows?.[id] ?? EMPTY;
}
