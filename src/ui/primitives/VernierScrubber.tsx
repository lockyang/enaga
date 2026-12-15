import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { useVernierController } from './useVernierController';
import type { VernierVariant } from './vernierCanvas';

export type { VernierVariant } from './vernierCanvas';

export interface VernierScrubberProps {
  value: number;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  majorInterval?: number | undefined;
  unit?: string | undefined;
  label?: string | undefined;
  formatValue?: ((value: number) => string) | undefined;
  onChange: (value: number) => void;
  onCommit?: ((value: number) => void) | undefined;
  variant?: VernierVariant | undefined;
  tickSpacingPx?: number | undefined;
  height?: number | undefined;
  className?: string | undefined;
  testId?: string | undefined;
}

const FEATURED_HEIGHT = 156;
const COMPACT_HEIGHT = 58;

function useContainerWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(280);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

interface VernierStageProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  height: number;
  variant: VernierVariant;
  ariaLabel: string;
  min: number;
  max: number;
  value: number;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerEnd: (event: PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  children?: ReactNode | undefined;
}

function VernierStage(props: VernierStageProps) {
  const radius =
    props.variant === 'featured' ? 'rounded-[var(--radius-lg)]' : 'rounded-[var(--radius-md)]';

  return (
    <div
      ref={props.containerRef}
      role="slider"
      tabIndex={0}
      aria-label={props.ariaLabel}
      aria-valuemin={props.min}
      aria-valuemax={props.max}
      aria-valuenow={props.value}
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerEnd}
      onPointerCancel={props.onPointerEnd}
      onKeyDown={props.onKeyDown}
      style={{ height: props.height, touchAction: 'none' }}
      className={`relative w-full cursor-ew-resize touch-none overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-cobalt)] ${radius}`}
    >
      <canvas
        ref={props.canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />
      {props.children}
    </div>
  );
}

function VernierFeaturedReadout({
  formatted,
  label,
}: {
  formatted: string;
  label?: string | undefined;
}) {
  return (
    <div className="pointer-events-none relative z-10 flex flex-col items-center pt-4">
      <span
        data-testid="vernier-readout"
        className="tabular-readout text-[30px] leading-none font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
      >
        {formatted}
      </span>
      {label ? (
        <span className="mt-2 text-[10px] leading-none font-semibold tracking-[0.22em] text-[var(--text-muted)] uppercase">
          {label}
        </span>
      ) : null}
    </div>
  );
}

export function VernierScrubber({
  value,
  min = 0,
  max = 120,
  step = 1,
  majorInterval = 5,
  unit = '',
  label,
  formatValue,
  onChange,
  onCommit,
  variant = 'compact',
  tickSpacingPx,
  height,
  className = '',
  testId,
}: VernierScrubberProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const width = useContainerWidth(containerRef);
  const resolvedHeight = height ?? (variant === 'featured' ? FEATURED_HEIGHT : COMPACT_HEIGHT);

  const ctrl = useVernierController(canvasRef, {
    value,
    min,
    max,
    step,
    majorInterval,
    tickSpacingPx,
    height: resolvedHeight,
    variant,
    width,
    onChange,
    onCommit,
  });

  const formatted = formatValue
    ? formatValue(ctrl.displayReadout)
    : `${ctrl.displayReadout}${unit ? ` ${unit}` : ''}`;

  const stage = (
    <VernierStage
      containerRef={containerRef}
      canvasRef={canvasRef}
      height={resolvedHeight}
      variant={variant}
      ariaLabel={label ?? t('ui.vernierDefaultLabel')}
      min={min}
      max={max}
      value={ctrl.displayReadout}
      onPointerDown={ctrl.onPointerDown}
      onPointerMove={ctrl.onPointerMove}
      onPointerEnd={ctrl.onPointerEnd}
      onKeyDown={ctrl.onKeyDown}
    >
      {variant === 'featured' ? (
        <VernierFeaturedReadout formatted={formatted} label={label} />
      ) : null}
    </VernierStage>
  );

  if (variant === 'featured') {
    return (
      <div data-testid={testId} className={`select-none ${className}`}>
        {stage}
      </div>
    );
  }

  return (
    <div data-testid={testId} className={`flex flex-col gap-1.5 select-none ${className}`}>
      <div className="flex items-baseline justify-between px-1">
        {label ? (
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>
        ) : (
          <span />
        )}
        <span
          data-testid="vernier-readout"
          className="tabular-readout text-[18px] leading-none font-semibold tracking-tight text-[var(--text-primary)]"
        >
          {formatted}
        </span>
      </div>
      {stage}
    </div>
  );
}
