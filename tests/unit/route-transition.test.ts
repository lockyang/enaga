import { describe, expect, it } from 'vitest';
import { PULL_MAX_PX, computePullDistance } from '../../src/ui/gestures/pullToSyncLogic';
import { shouldDismissDrawer } from '../../src/ui/gestures/SwipeableDrawer';
import { computeRouteTransitionDirection } from '../../src/ui/motion/routeTransitionLogic';
import { computeCircularRevealGeometry } from '../../src/ui/motion/themeTransition';

describe('route transition direction', () => {
  it('computes desktop section direction along the icon rail order', () => {
    expect(computeRouteTransitionDirection('tasks', 'calendar', 'desktop')).toBe(1);
    expect(computeRouteTransitionDirection('calendar', 'habits', 'desktop')).toBe(1);
    expect(computeRouteTransitionDirection('habits', 'tasks', 'desktop')).toBe(-1);
    expect(computeRouteTransitionDirection('pomodoro', 'eisenhower', 'desktop')).toBe(-1);
    expect(computeRouteTransitionDirection('tasks', 'tasks', 'desktop')).toBe(0);
    expect(computeRouteTransitionDirection('tasks', 'unknown', 'desktop')).toBe(0);
  });

  it('computes mobile tab direction including eisenhower sub-section', () => {
    expect(computeRouteTransitionDirection('today', 'calendar', 'mobile')).toBe(1);
    expect(computeRouteTransitionDirection('today', 'eisenhower', 'mobile')).toBe(1);
    expect(computeRouteTransitionDirection('eisenhower', 'calendar', 'mobile')).toBe(1);
    expect(computeRouteTransitionDirection('habits', 'today', 'mobile')).toBe(-1);
    expect(computeRouteTransitionDirection('calendar', 'calendar', 'mobile')).toBe(0);
  });
});

describe('theme circular reveal geometry', () => {
  it('computes clamped coordinates and corner distance radius', () => {
    const topLeft = computeCircularRevealGeometry(0, 0, 1280, 800);
    expect(topLeft.x).toBe(0);
    expect(topLeft.y).toBe(0);
    expect(topLeft.maxRadius).toBeCloseTo(Math.hypot(1280, 800), 4);

    const center = computeCircularRevealGeometry(640, 400, 1280, 800);
    expect(center.maxRadius).toBeCloseTo(Math.hypot(640, 400), 4);

    const clamped = computeCircularRevealGeometry(-40, 2000, 390, 844);
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBe(844);
    expect(clamped.maxRadius).toBeCloseTo(Math.hypot(390, 844), 4);
  });
});

describe('mobile gesture math', () => {
  it('caps pull-to-sync rubber-band distance asymptotically below PULL_MAX_PX', () => {
    expect(computePullDistance(0)).toBe(0);
    expect(computePullDistance(-30)).toBe(0);

    const small = computePullDistance(40);
    const medium = computePullDistance(140);
    const large = computePullDistance(600);
    expect(small).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(small);
    expect(large).toBeGreaterThan(medium);
    expect(large).toBeLessThan(PULL_MAX_PX);
  });

  it('dismisses swipeable drawer when distance or flick velocity passes threshold', () => {
    expect(shouldDismissDrawer(-80, 0, 264)).toBe(true);
    expect(shouldDismissDrawer(-10, -0.6, 264)).toBe(true);
    expect(shouldDismissDrawer(-30, -0.1, 264)).toBe(false);
  });
});
