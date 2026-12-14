import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskEntity } from '../../core/types';
import type { UpdateTaskPatch } from '../../db/repositories';

const SAVE_DEBOUNCE_MS = 400;

interface TaskTextDraft {
  taskId: string;
  title: string;
  content: string;
  savedTitle: string;
  savedContent: string;
  dirtyTitle: boolean;
  dirtyContent: boolean;
}

function syncDraftWithTask(draft: TaskTextDraft, task: TaskEntity): void {
  draft.savedTitle = task.title;
  draft.savedContent = task.content;
  if (draft.taskId !== task.id) {
    draft.taskId = task.id;
    draft.title = task.title;
    draft.content = task.content;
    draft.dirtyTitle = false;
    draft.dirtyContent = false;
    return;
  }
  if (!draft.dirtyTitle) draft.title = task.title;
  if (!draft.dirtyContent) draft.content = task.content;
}

function buildTextPatchFromDraft(draft: TaskTextDraft): {
  patch: UpdateTaskPatch | null;
  resetInvalidTitle: boolean;
} {
  const trimmedTitle = draft.title.trim();
  const patch: UpdateTaskPatch = {};
  let hasPatch = false;
  const resetInvalidTitle = draft.dirtyTitle && !trimmedTitle && draft.title !== draft.savedTitle;

  if (draft.dirtyTitle && trimmedTitle && trimmedTitle !== draft.savedTitle) {
    patch.title = trimmedTitle;
    draft.savedTitle = trimmedTitle;
    hasPatch = true;
  }
  if (draft.dirtyContent && draft.content !== draft.savedContent) {
    patch.content = draft.content;
    draft.savedContent = draft.content;
    hasPatch = true;
  }

  draft.dirtyTitle = false;
  draft.dirtyContent = false;

  return {
    patch: hasPatch ? patch : null,
    resetInvalidTitle,
  };
}

/** Manages task title/content inputs with 400ms debounced persistence and immediate blur/unmount flush. */
export function useDebouncedTaskText(task: TaskEntity, onPatch: (patch: UpdateTaskPatch) => void) {
  const [title, setTitleState] = useState(task.title);
  const [content, setContentState] = useState(task.content);
  const [syncedTitle, setSyncedTitle] = useState(task.title);
  const [syncedContent, setSyncedContent] = useState(task.content);

  const timerRef = useRef<number | null>(null);
  const draftRef = useRef<TaskTextDraft>({
    taskId: task.id,
    title: task.title,
    content: task.content,
    savedTitle: task.title,
    savedContent: task.content,
    dirtyTitle: false,
    dirtyContent: false,
  });
  const onPatchRef = useRef(onPatch);

  useEffect(() => {
    onPatchRef.current = onPatch;
  }, [onPatch]);

  if (task.title !== syncedTitle) {
    setSyncedTitle(task.title);
    setTitleState(task.title);
  }
  if (task.content !== syncedContent) {
    setSyncedContent(task.content);
    setContentState(task.content);
  }

  useEffect(() => {
    syncDraftWithTask(draftRef.current, task);
  }, [task]);

  const flushNow = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const { patch, resetInvalidTitle } = buildTextPatchFromDraft(draftRef.current);
    if (patch) onPatchRef.current(patch);
    else if (resetInvalidTitle) {
      setTitleState(draftRef.current.savedTitle);
      draftRef.current.title = draftRef.current.savedTitle;
    }
  }, []);

  const scheduleSave = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      flushNow();
    }, SAVE_DEBOUNCE_MS);
  }, [flushNow]);

  useEffect(() => flushNow, [flushNow, task.id]);

  const setTitle = useCallback(
    (next: string) => {
      setTitleState(next);
      draftRef.current.title = next;
      draftRef.current.dirtyTitle = true;
      scheduleSave();
    },
    [scheduleSave],
  );

  const setContent = useCallback(
    (next: string) => {
      setContentState(next);
      draftRef.current.content = next;
      draftRef.current.dirtyContent = true;
      scheduleSave();
    },
    [scheduleSave],
  );

  const applyExternalContent = useCallback((next: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setContentState(next);
    setSyncedContent(next);
    draftRef.current.content = next;
    draftRef.current.savedContent = next;
    draftRef.current.dirtyContent = false;
  }, []);

  return { title, content, setTitle, setContent, flushNow, applyExternalContent };
}
