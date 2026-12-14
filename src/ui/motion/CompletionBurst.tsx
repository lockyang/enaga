import { useEffect, useState } from 'react';

export interface CompletionBurstProps {
  active: boolean;
  color: string;
  size?: number | undefined;
}

const TICK_ANGLES = [0, 60, 120, 180, 240, 300] as const;

/** Geometric precision reticle burst triggered on false-to-true completion transitions. */
export function CompletionBurst({ active, color, size = 32 }: CompletionBurstProps) {
  const [prevActive, setPrevActive] = useState(active);
  const [burstId, setBurstId] = useState(0);
  const [visible, setVisible] = useState(false);

  if (active !== prevActive) {
    setPrevActive(active);
    if (active) {
      setBurstId((prev) => prev + 1);
      setVisible(true);
    } else {
      setVisible(false);
    }
  }

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [visible, burstId]);

  if (!visible) return null;

  return (
    <svg
      key={burstId}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible"
    >
      <circle
        cx="16"
        cy="16"
        r="11"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        className="enaga-burst-ring"
      />
      {TICK_ANGLES.map((angle) => (
        <g key={angle} transform={`rotate(${angle} 16 16)`}>
          <line
            x1="16"
            y1="3.5"
            x2="16"
            y2="0.5"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            className="enaga-burst-tick"
          />
        </g>
      ))}
    </svg>
  );
}
