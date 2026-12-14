import { useOutletContext } from 'react-router';
import type { TaskEntity } from '../core/types';

export interface AppLayoutOutletContext {
  readonly isMobile: boolean;
  readonly isTablet: boolean;
  readonly showSidebarToggle: boolean;
  readonly onToggleSidebar: () => void;
  readonly quickAddInputRef: React.RefObject<HTMLInputElement | null>;
  readonly onVisibleTasksChange: (tasks: TaskEntity[]) => void;
}

export function useAppLayoutContext(): AppLayoutOutletContext {
  return useOutletContext<AppLayoutOutletContext>();
}
