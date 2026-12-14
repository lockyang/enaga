import { useEffect, useState } from 'react';

export interface VisualViewportState {
  width: number;
  height: number;
  offsetTop: number;
  keyboardHeight: number;
  isKeyboardOpen: boolean;
}

const KEYBOARD_THRESHOLD_PX = 80;

function readVisualViewport(): VisualViewportState {
  if (typeof window === 'undefined') {
    return {
      width: 0,
      height: 0,
      offsetTop: 0,
      keyboardHeight: 0,
      isKeyboardOpen: false,
    };
  }

  const vv = window.visualViewport;
  const width = vv ? vv.width : window.innerWidth;
  const height = vv ? vv.height : window.innerHeight;
  const offsetTop = vv ? vv.offsetTop : 0;
  const keyboardHeight = vv ? Math.max(0, Math.round(window.innerHeight - height - offsetTop)) : 0;

  return {
    width,
    height,
    offsetTop,
    keyboardHeight,
    isKeyboardOpen: keyboardHeight > KEYBOARD_THRESHOLD_PX,
  };
}

export function useVisualViewport(): VisualViewportState {
  const [viewport, setViewport] = useState<VisualViewportState>(() => readVisualViewport());

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const update = () => {
      setViewport((prev) => {
        const next = readVisualViewport();
        if (
          prev.width === next.width &&
          prev.height === next.height &&
          prev.offsetTop === next.offsetTop &&
          prev.keyboardHeight === next.keyboardHeight &&
          prev.isKeyboardOpen === next.isKeyboardOpen
        ) {
          return prev;
        }
        return next;
      });
    };

    update();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return viewport;
}
