import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EASE_ENTER,
  EASE_EXIT,
  EASE_STANDARD,
  SPRING_BOUNCE,
  SPRING_CHECK,
  SPRING_DRAWER,
  SPRING_GENTLE,
  SPRING_NUM,
  SPRING_SNAPPY,
  SPRING_TACTILE,
} from '../../src/ui/motion/presets';

describe('motion presets and reduced-motion css coverage', () => {
  it('defines valid cubic-bezier easing tuples', () => {
    for (const tuple of [EASE_STANDARD, EASE_ENTER, EASE_EXIT]) {
      expect(tuple).toHaveLength(4);
      expect(tuple[0]).toBeGreaterThanOrEqual(0);
      expect(tuple[0]).toBeLessThanOrEqual(1);
      expect(tuple[2]).toBeGreaterThanOrEqual(0);
      expect(tuple[2]).toBeLessThanOrEqual(1);
    }
  });

  it('defines positive spring physics parameters for every spring preset', () => {
    const springs = [
      SPRING_SNAPPY,
      SPRING_CHECK,
      SPRING_GENTLE,
      SPRING_BOUNCE,
      SPRING_TACTILE,
      SPRING_DRAWER,
      SPRING_NUM,
    ];

    for (const spring of springs) {
      expect(spring).toMatchObject({ type: 'spring' });
      const typed = spring as { stiffness: number; damping: number; mass: number };
      expect(typed.stiffness).toBeGreaterThan(0);
      expect(typed.damping).toBeGreaterThan(0);
      expect(typed.mass).toBeGreaterThan(0);
    }
  });

  it('gates custom .enaga-* motion rules inside prefers-reduced-motion: no-preference', async () => {
    const cssPath = path.resolve(process.cwd(), 'src/styles/motion.css');
    const css = await fs.readFile(cssPath, 'utf8');

    expect(css).not.toContain('prefers-reduced-motion: reduce');
    expect(css).not.toContain('animation: none !important');
    expect(css).not.toContain('transition: none !important');

    const [baseSection, motionSection] = css.split(
      '@media (prefers-reduced-motion: no-preference)',
    );
    expect(baseSection).toBeDefined();
    expect(motionSection).toBeTruthy();

    expect(baseSection).not.toMatch(/\banimation(?:-name)?\s*:/);
    expect(baseSection).not.toMatch(/\btransition\s*:/);
    expect(baseSection).toContain('.enaga-strike-bar-active');
    expect(baseSection).toContain('transform: scaleX(1)');

    const expectedMotionSelectors = [
      '.enaga-radix-overlay',
      '.enaga-radix-dialog',
      '.enaga-radix-popover',
      '.enaga-task-enter',
      '.enaga-task-landing-pulse',
      '.enaga-sync-check-pop',
      '.enaga-burst-ring',
      '.enaga-burst-tick',
      '.enaga-strike-bar',
      '.enaga-toast-progress',
      '.enaga-pulse-dot',
      '.enaga-tab-panel',
      '.enaga-eq-bar',
      '.enaga-row-indicator',
      '.enaga-keycap-pop',
      '.enaga-theme-transitioning::view-transition-old(root)',
      '.enaga-theme-transitioning::view-transition-new(root)',
    ];

    for (const selector of expectedMotionSelectors) {
      expect(motionSection).toContain(selector);
    }
  });
});
