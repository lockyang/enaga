/**
 * Frame-rate-independent exponential damping helper.
 * Clamps dt to [0, 0.05] to guarantee stability across frame drops and 60Hz/120Hz displays.
 */
export function damp(current: number, target: number, dt: number, lambda = 18): number {
  const clampedDt = Math.max(0, Math.min(dt, 0.05));
  return current + (target - current) * (1 - Math.exp(-lambda * clampedDt));
}
