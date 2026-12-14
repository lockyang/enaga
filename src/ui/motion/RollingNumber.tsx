import { m } from 'motion/react';
import { useState } from 'react';
import { cn } from '../../lib/utils';
import { SPRING_NUM } from './presets';

export interface RollingNumberProps {
  value: number;
  className?: string | undefined;
  suffix?: string | undefined;
  testId?: string | undefined;
}

/** Single-node numeric readout that animates vertically when its value changes. */
export function RollingNumber({ value, className, suffix, testId }: RollingNumberProps) {
  const [prev, setPrev] = useState(value);
  const [dir, setDir] = useState<1 | -1 | 0>(0);

  if (value !== prev) {
    setDir(value > prev ? 1 : -1);
    setPrev(value);
  }

  return (
    <span
      data-testid={testId}
      className={cn('tabular-readout inline-flex overflow-hidden align-baseline', className)}
    >
      <m.span
        key={value}
        initial={dir === 0 ? false : { y: dir > 0 ? 7 : -7, opacity: 0.25 }}
        animate={{ y: 0, opacity: 1 }}
        transition={SPRING_NUM}
        className="inline-block"
      >
        {value}
        {suffix ?? ''}
      </m.span>
    </span>
  );
}
