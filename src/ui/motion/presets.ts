import type { Transition } from 'motion/react';

export const EASE_STANDARD = [0.2, 0, 0, 1] as const;

export const EASE_ENTER = [0.16, 1, 0.3, 1] as const;

export const EASE_EXIT = [0.4, 0, 1, 1] as const;

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 32,
  mass: 0.9,
};

export const SPRING_CHECK: Transition = {
  type: 'spring',
  stiffness: 540,
  damping: 24,
  mass: 0.7,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 30,
  mass: 1,
};

export const SPRING_BOUNCE: Transition = {
  type: 'spring',
  stiffness: 620,
  damping: 22,
  mass: 0.65,
};

export const SPRING_TACTILE: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.75,
};

export const SPRING_DRAWER: Transition = {
  type: 'spring',
  stiffness: 400,
  damping: 36,
  mass: 0.9,
};

export const SPRING_NUM: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 34,
  mass: 0.7,
};
