import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import type { ReactNode } from 'react';

export interface AppMotionProviderProps {
  children: ReactNode;
}

/** Provides shared motion features and respects user reduced-motion preference. */
export function AppMotionProvider({ children }: AppMotionProviderProps) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
