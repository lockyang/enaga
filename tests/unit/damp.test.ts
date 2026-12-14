import { describe, expect, it } from 'vitest';
import { damp } from '../../src/core/damp';

describe('damp', () => {
  it('converges smoothly toward the target value', () => {
    let value = 0;
    const target = 100;
    const dt = 1 / 60;

    for (let step = 0; step < 60; step += 1) {
      const next = damp(value, target, dt, 18);
      expect(next).toBeGreaterThan(value);
      expect(next).toBeLessThanOrEqual(target);
      value = next;
    }

    expect(value).toBeCloseTo(100, 3);
    expect(damp(100, 100, dt, 18)).toBe(100);
  });

  it('converges downward when current is greater than target', () => {
    let value = 120;
    const target = 20;

    for (let step = 0; step < 60; step += 1) {
      const next = damp(value, target, 1 / 60, 18);
      expect(next).toBeLessThan(value);
      expect(next).toBeGreaterThanOrEqual(target);
      value = next;
    }

    expect(value).toBeCloseTo(target, 3);
  });

  it('clamps huge dt values to 0.05s and negative dt values to 0', () => {
    const atMaxDt = damp(0, 100, 0.05, 18);
    expect(damp(0, 100, 0.5, 18)).toBeCloseTo(atMaxDt, 12);
    expect(damp(0, 100, 10, 18)).toBeCloseTo(atMaxDt, 12);
    expect(damp(25, 100, -0.1, 18)).toBe(25);
  });

  it('produces frame-rate-invariant results between 60Hz and 120Hz', () => {
    const durationSec = 0.5;
    const lambda = 18;
    const target = 144;

    let value60Hz = 0;
    const steps60 = Math.round(durationSec * 60);
    for (let i = 0; i < steps60; i += 1) {
      value60Hz = damp(value60Hz, target, 1 / 60, lambda);
    }

    let value120Hz = 0;
    const steps120 = Math.round(durationSec * 120);
    for (let i = 0; i < steps120; i += 1) {
      value120Hz = damp(value120Hz, target, 1 / 120, lambda);
    }

    expect(Math.abs(value60Hz - value120Hz)).toBeLessThan(1e-6);
  });
});
