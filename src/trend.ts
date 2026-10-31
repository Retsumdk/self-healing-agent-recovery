import { leastSquares } from "./math.js";

export interface TrendPoint {
  t: number;
  value: number;
}

/**
 * Fit value as a linear function of time (ms since the first point).
 * Returns slope (per ms), intercept on the relative axis, and r2.
 */
export function fitTrend(
  points: readonly TrendPoint[],
): { slope: number; intercept: number; r2: number } {
  if (points.length === 0) return { slope: 0, intercept: 0, r2: 0 };
  const t0 = points[0]!.t;
  const xs = points.map((p) => p.t - t0);
  const ys = points.map((p) => p.value);
  return leastSquares(xs, ys);
}
