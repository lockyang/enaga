import { describe, expect, it } from 'vitest';
import { isImeComposing } from '../../src/lib/ime';

describe('isImeComposing', () => {
  it('detects composition from React synthetic nativeEvent.isComposing', () => {
    expect(isImeComposing({ nativeEvent: { isComposing: true, keyCode: 13 } })).toBe(true);
  });

  it('detects composition from native KeyboardEvent-like isComposing', () => {
    expect(isImeComposing({ isComposing: true, keyCode: 13 })).toBe(true);
  });

  it('detects Safari WebKit composition fallback via nativeEvent.keyCode === 229', () => {
    expect(isImeComposing({ nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true);
  });

  it('detects Safari WebKit composition fallback via top-level keyCode === 229', () => {
    expect(isImeComposing({ isComposing: false, keyCode: 229 })).toBe(true);
  });

  it('returns false for normal Enter with isComposing: false and keyCode: 13', () => {
    expect(isImeComposing({ nativeEvent: { isComposing: false, keyCode: 13 } })).toBe(false);
    expect(isImeComposing({ isComposing: false, keyCode: 13 })).toBe(false);
  });

  it('returns false when composition fields are omitted', () => {
    expect(isImeComposing({})).toBe(false);
  });
});
