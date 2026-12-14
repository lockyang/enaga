import { describe, expect, it } from 'vitest';
import { getVernierGeometry } from '../../src/ui/primitives/vernierCanvas';
import { snapToStep } from '../../src/ui/primitives/useVernierController';

describe('VernierScrubber geometry and snapping', () => {
  it('computes Dinggao featured geometry with bounded scale and vertical clearance', () => {
    const desktop = getVernierGeometry(540, 156, 'featured');
    expect(desktop.scale).toBeCloseTo(1, 3);
    expect(desktop.rulerY).toBeCloseTo(156 * 0.72, 3);
    expect(desktop.sigma).toBeCloseTo(46, 3);
    expect(desktop.needleH).toBeCloseTo(54, 3);
    expect(desktop.tickSpacing).toBeCloseTo(12.2, 3);

    const narrow = getVernierGeometry(320, 156, 'featured');
    expect(narrow.scale).toBe(0.78);
    expect(narrow.rulerY - narrow.needleH * 0.52 - 5 * narrow.scale).toBeGreaterThan(75);
  });

  it('computes compact geometry for DueDatePopover', () => {
    const compact = getVernierGeometry(252, 58, 'compact');
    expect(compact.scale).toBeCloseTo(0.6, 2);
    expect(compact.rulerY).toBeCloseTo(58 * 0.56, 3);
  });

  it('snaps values cleanly within bounds', () => {
    expect(snapToStep(24.6, 5, 90, 1)).toBe(25);
    expect(snapToStep(1, 5, 90, 1)).toBe(5);
    expect(snapToStep(120, 5, 90, 1)).toBe(90);
    expect(snapToStep(13, -60, 240, 5)).toBe(15);
  });
});
