import { m, type Variants } from 'motion/react';
import { useState } from 'react';
import { Outlet } from 'react-router';
import type { AppLayoutOutletContext } from '../../router/layoutContext';
import { EASE_ENTER } from './presets';
import {
  computeRouteTransitionDirection,
  type RouteTransitionMode,
  type TransitionDirection,
} from './routeTransitionLogic';

interface AnimatedRouteOutletProps {
  readonly mode: RouteTransitionMode;
  readonly transitionKey: string;
  readonly outletContext: AppLayoutOutletContext;
}

const MOBILE_VARIANTS: Variants = {
  enter: (dir: TransitionDirection) => ({
    opacity: 0,
    x: dir * 22,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.2, ease: EASE_ENTER },
  },
};

const DESKTOP_VARIANTS: Variants = {
  enter: (dir: TransitionDirection) => ({
    opacity: 0,
    y: dir * 12,
    scale: 0.992,
  }),
  center: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: EASE_ENTER },
  },
};

/** Renders the matched child route with deadlock-free spatial direction-aware entrance transitions. */
export function AnimatedRouteOutlet({
  mode,
  transitionKey,
  outletContext,
}: AnimatedRouteOutletProps) {
  const [prevKey, setPrevKey] = useState(transitionKey);
  const [direction, setDirection] = useState<TransitionDirection>(0);

  if (transitionKey !== prevKey) {
    setDirection(computeRouteTransitionDirection(prevKey, transitionKey, mode));
    setPrevKey(transitionKey);
  }

  const variants = mode === 'mobile' ? MOBILE_VARIANTS : DESKTOP_VARIANTS;

  return (
    <m.div
      key={transitionKey}
      custom={direction}
      variants={variants}
      initial={direction === 0 ? false : 'enter'}
      animate="center"
      data-testid="route-transition-stage"
      data-transition-direction={String(direction)}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <Outlet context={outletContext} />
    </m.div>
  );
}
