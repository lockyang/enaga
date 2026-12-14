export interface ImeKeyboardEventLike {
  readonly nativeEvent?: {
    readonly isComposing?: boolean | undefined;
    readonly keyCode?: number | undefined;
  };
  readonly isComposing?: boolean | undefined;
  readonly keyCode?: number | undefined;
}

/**
 * Returns true while an IME composition session is active for a keyboard event.
 * Checks both React synthetic `nativeEvent` and native `KeyboardEvent` shapes,
 * including the WebKit/Safari `keyCode === 229` fallback (WebKit bug 165004).
 */
export function isImeComposing(event: ImeKeyboardEventLike): boolean {
  return Boolean(
    (event.nativeEvent?.isComposing ?? event.isComposing) ||
    (event.nativeEvent?.keyCode ?? event.keyCode) === 229,
  );
}
