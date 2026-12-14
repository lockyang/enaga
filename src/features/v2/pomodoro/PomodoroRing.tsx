import { AnimatePresence, m } from 'motion/react';
import { EASE_ENTER } from '../../../ui/motion/presets';
import './pomodoro.css';
import type { TimerMode, TimerPhase } from './pomodoroLogic';

export interface PomodoroRingProps {
  formattedTime: string;
  progress: number;
  phase: TimerPhase;
  mode: TimerMode;
}

const RING_SIZE = 248;
const CENTER = RING_SIZE / 2;
const RADIUS = 100;
const PULSE_RADIUS = 114;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function getStatusText(phase: TimerPhase, mode: TimerMode): string {
  if (phase === 'running') return mode === 'countdown' ? '专注进行中' : '正计时进行中';
  if (phase === 'paused') return '已暂停';
  return mode === 'countdown' ? '准备就绪 · 倒计时' : '准备就绪 · 正计时';
}

export function PomodoroRing({ formattedTime, progress, phase, mode }: PomodoroRingProps) {
  const clamped = Math.max(0, Math.min(1, progress));
  const strokeDashoffset = CIRCUMFERENCE * (1 - clamped);
  const angle = -Math.PI / 2 + clamped * Math.PI * 2;
  const dotX = CENTER + RADIUS * Math.cos(angle);
  const dotY = CENTER + RADIUS * Math.sin(angle);
  const showDot = phase !== 'idle' || clamped > 0;

  return (
    <div className="relative flex items-center justify-center py-2">
      <div className="relative h-[248px] w-[248px]">
        <svg viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} className="h-full w-full" aria-hidden="true">
          {phase === 'running' && (
            <circle
              cx={CENTER}
              cy={CENTER}
              r={PULSE_RADIUS}
              fill="none"
              stroke="var(--accent-ice)"
              strokeWidth={1.5}
              className="pomodoro-ring-breathe"
            />
          )}

          <circle
            cx={CENTER}
            cy={CENTER}
            r={107}
            fill="none"
            stroke="var(--border-default)"
            strokeWidth={1}
            strokeDasharray="2 10"
            className={phase === 'running' ? 'pomodoro-ring-ticks' : 'opacity-45'}
          />

          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={4}
          />

          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="var(--accent-cobalt)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
            style={{
              transition: 'stroke-dashoffset var(--dur-normal) var(--ease-standard)',
            }}
          />

          {showDot && (
            <circle
              cx={dotX}
              cy={dotY}
              r={5}
              fill="var(--accent-ice)"
              stroke="var(--bg-canvas)"
              strokeWidth={2}
            />
          )}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="pomodoro-readout-backing flex h-[168px] w-[168px] flex-col items-center justify-center rounded-full px-4 text-center">
            <span
              data-testid="pomodoro-readout"
              className="tabular-readout text-over-motion text-[42px] leading-none font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {formattedTime}
            </span>
            <AnimatePresence mode="wait" initial={false}>
              <m.span
                key={`${phase}-${mode}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_ENTER }}
                className="text-over-motion mt-2 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                {getStatusText(phase, mode)}
              </m.span>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
