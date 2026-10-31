/** Shared math helpers. Zero-dependency by design. */

/** Clamp n into [lo, hi]. */
export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Least-squares linear fit y = slope*x + intercept over paired arrays. */
export function leastSquares(xs: readonly number[], ys: readonly number[]): { slope: number; intercept: number; r2: number } {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return { slope: 0, intercept: n === 1 ? ys[0]! : 0, r2: 0 };
  const meanX = xs.reduce((a, v) => a + v, 0) / n;
  const meanY = ys.reduce((a, v) => a + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return { slope: 0, intercept: meanY, r2: 0 };
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r2 = syy === 0 ? 1 : clamp((sxy * sxy) / (sxx * syy), 0, 1);
  return { slope, intercept, r2 };
}

/** Mean of a numeric array (empty safe). */
export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, v) => a + v, 0) / values.length;
}

/** Fixed-width zero-padded integer. */
export function pad(n: number, width: number): string {
  const s = String(Math.trunc(Math.abs(n)));
  const sign = n < 0 ? "-" : "";
  return sign + "0".repeat(Math.max(0, width - s.length)) + s;
}
