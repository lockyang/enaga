import { describe, expect, it } from 'vitest';
import {
  generateKeyBetween,
  generateNKeysBetween,
  rebalanceSortOrders,
} from '../../src/core/fractionalIndex';

const BASE62_RE = /^[0-9A-Za-z]+$/;

function assertStrictlySorted(keys: readonly string[]): void {
  for (let i = 1; i < keys.length; i += 1) {
    const prev = keys[i - 1]!;
    const curr = keys[i]!;
    expect(prev < curr).toBe(true);
  }
  expect(new Set(keys).size).toBe(keys.length);
}

describe('fractionalIndex', () => {
  it('handles null/undefined bounds and generates valid base-62 keys', () => {
    const first = generateKeyBetween(null, null);
    const second = generateKeyBetween(undefined, undefined);
    expect(first).toBe(second);
    expect(BASE62_RE.test(first)).toBe(true);

    const before = generateKeyBetween(null, first);
    const after = generateKeyBetween(first, null);
    const mid = generateKeyBetween(before, after);

    expect(before < first).toBe(true);
    expect(first < after).toBe(true);
    expect(before < mid && mid < after).toBe(true);
  });

  it('supports 500 consecutive prepends without collisions or blowup', () => {
    const keys: string[] = [generateKeyBetween(null, null)];
    for (let i = 0; i < 500; i += 1) {
      const next = generateKeyBetween(null, keys[0]);
      expect(BASE62_RE.test(next)).toBe(true);
      expect(next < keys[0]!).toBe(true);
      keys.unshift(next);
    }

    expect(keys).toHaveLength(501);
    assertStrictlySorted(keys);
    const maxLen = Math.max(...keys.map((k) => k.length));
    expect(maxLen).toBeLessThanOrEqual(4);
  });

  it('supports 500 consecutive appends without collisions or blowup', () => {
    const keys: string[] = [generateKeyBetween(null, null)];
    for (let i = 0; i < 500; i += 1) {
      const next = generateKeyBetween(keys.at(-1), null);
      expect(BASE62_RE.test(next)).toBe(true);
      expect(keys.at(-1)! < next).toBe(true);
      keys.push(next);
    }

    expect(keys).toHaveLength(501);
    assertStrictlySorted(keys);
    const maxLen = Math.max(...keys.map((k) => k.length));
    expect(maxLen).toBeLessThanOrEqual(4);
  });

  it('supports 500 consecutive midpoint insertions without collisions or unbounded blowup', () => {
    const left = generateKeyBetween(null, null);
    const right = generateKeyBetween(left, null);
    let low = left;
    const inserted: string[] = [];

    for (let i = 0; i < 500; i += 1) {
      const mid = generateKeyBetween(low, right);
      expect(BASE62_RE.test(mid)).toBe(true);
      expect(low < mid).toBe(true);
      expect(mid < right).toBe(true);
      inserted.push(mid);
      low = mid;
    }

    assertStrictlySorted([left, ...inserted, right]);
    // Base-62 packs ~5.95 bits per character; 500 worst-case same-side bisections stay < 100 chars.
    const maxLen = Math.max(...inserted.map((k) => k.length));
    expect(maxLen).toBeLessThan(100);
  });

  it('supports 500 alternating midpoint insertions with very compact keys', () => {
    let low = generateKeyBetween(null, null);
    let high = generateKeyBetween(low, null);
    const all = [low, high];

    for (let i = 0; i < 500; i += 1) {
      const mid = generateKeyBetween(low, high);
      expect(low < mid && mid < high).toBe(true);
      all.push(mid);
      if (i % 2 === 0) {
        low = mid;
      } else {
        high = mid;
      }
    }

    const sorted = [...all].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    assertStrictlySorted(sorted);
    const maxLen = Math.max(...all.map((k) => k.length));
    expect(maxLen).toBeLessThanOrEqual(90);
  });

  it('generates N evenly spaced keys between bounds and rebalances cleanly', () => {
    expect(generateNKeysBetween(null, null, 0)).toEqual([]);
    expect(rebalanceSortOrders(0)).toEqual([]);

    const single = generateNKeysBetween('a0', 'a5', 1);
    expect(single).toHaveLength(1);
    expect('a0' < single[0]! && single[0]! < 'a5').toBe(true);

    const between = generateNKeysBetween('a0', 'a1', 50);
    expect(between).toHaveLength(50);
    assertStrictlySorted(['a0', ...between, 'a1']);

    const prepended = generateNKeysBetween(null, 'a0', 100);
    expect(prepended).toHaveLength(100);
    assertStrictlySorted([...prepended, 'a0']);

    const rebalanced = rebalanceSortOrders(200);
    expect(rebalanced).toHaveLength(200);
    assertStrictlySorted(rebalanced);
    expect(Math.max(...rebalanced.map((k) => k.length))).toBeLessThanOrEqual(3);
  });

  it('handles equal or inverted bounds deterministically', () => {
    const equalNext = generateKeyBetween('a0', 'a0');
    expect('a0' < equalNext).toBe(true);
    expect(generateKeyBetween('a0', 'a0')).toBe(equalNext);

    const invertedMid = generateKeyBetween('a2', 'a0');
    expect('a0' < invertedMid && invertedMid < 'a2').toBe(true);
  });

  it('handles arbitrary valid base-62 bounds via fallback', () => {
    const mid = generateKeyBetween('a', 'c');
    expect('a' < mid && mid < 'c').toBe(true);

    const tight = generateKeyBetween('a', 'b');
    expect('a' < tight && tight < 'b').toBe(true);
  });
});
