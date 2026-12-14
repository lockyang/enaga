import { describe, expect, it } from 'vitest';
import { computeScrollShadowState } from '../../src/ui/primitives/ScrollShadowContainer';

describe('computeScrollShadowState', () => {
  it('hides both shadows when content does not overflow', () => {
    expect(
      computeScrollShadowState({
        scrollTop: 0,
        clientHeight: 400,
        scrollHeight: 400,
      }),
    ).toEqual({ showTop: false, showBottom: false });

    expect(
      computeScrollShadowState({
        scrollTop: 0,
        clientHeight: 400,
        scrollHeight: 320,
      }),
    ).toEqual({ showTop: false, showBottom: false });
  });

  it('shows only bottom shadow when scrolled to the top of overflowing content', () => {
    expect(
      computeScrollShadowState({
        scrollTop: 0,
        clientHeight: 400,
        scrollHeight: 900,
      }),
    ).toEqual({ showTop: false, showBottom: true });
  });

  it('shows both shadows in the middle of scrollable content', () => {
    expect(
      computeScrollShadowState({
        scrollTop: 180,
        clientHeight: 400,
        scrollHeight: 900,
      }),
    ).toEqual({ showTop: true, showBottom: true });
  });

  it('shows only top shadow when scrolled to the bottom', () => {
    expect(
      computeScrollShadowState({
        scrollTop: 500,
        clientHeight: 400,
        scrollHeight: 900,
      }),
    ).toEqual({ showTop: true, showBottom: false });
  });

  it('respects the subpixel threshold for overflow and edges', () => {
    // Overflow <= default threshold (2px) is treated as non-scrollable
    expect(
      computeScrollShadowState({
        scrollTop: 0,
        clientHeight: 400,
        scrollHeight: 402,
      }),
    ).toEqual({ showTop: false, showBottom: false });

    // Overflow > threshold becomes scrollable
    expect(
      computeScrollShadowState({
        scrollTop: 0,
        clientHeight: 400,
        scrollHeight: 403,
      }),
    ).toEqual({ showTop: false, showBottom: true });

    // Subpixel scrollTop <= 2 keeps top shadow hidden; within 2px of bottom keeps bottom shadow hidden
    expect(
      computeScrollShadowState({
        scrollTop: 1.5,
        clientHeight: 400,
        scrollHeight: 900,
      }),
    ).toEqual({ showTop: false, showBottom: true });

    expect(
      computeScrollShadowState({
        scrollTop: 498.4,
        clientHeight: 400,
        scrollHeight: 900,
      }),
    ).toEqual({ showTop: true, showBottom: false });

    // Custom threshold override
    expect(
      computeScrollShadowState({
        scrollTop: 4,
        clientHeight: 400,
        scrollHeight: 900,
        threshold: 5,
      }),
    ).toEqual({ showTop: false, showBottom: true });
  });
});
