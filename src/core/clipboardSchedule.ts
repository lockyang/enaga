import { parseQuickAddInput, type NlpParseResult } from './nlp';

export interface DetectClipboardOptions {
  readonly referenceDate?: Date | undefined;
  readonly pmThresholdHour?: number | undefined;
}

export interface ClipboardScheduleDetection {
  readonly rawText: string;
  readonly normalizedText: string;
  readonly fingerprint: string;
  readonly parsed: NlpParseResult;
  readonly reason: 'datetime' | 'repeat' | 'meeting' | 'batch';
  readonly needsTitle: boolean;
}

const CLIPBOARD_SEEN_STORAGE_KEY = 'enaga_clipboard_seen_v1';
const MAX_SEEN_FINGERPRINTS = 20;
const MIN_CLIPBOARD_LENGTH = 3;
const MAX_CLIPBOARD_LENGTH = 280;
const MAX_NON_EMPTY_LINES = 5;

const CODE_SNIPPET_REGEX = /[{};]|=>|\b(?:function|const|let|var|import|export|SELECT|INSERT)\b/;
const PURE_URL_REGEX = /^https?:\/\/\S+$/i;
const PURE_DIGITS_REGEX = /^\d[\d\s-]*$/;
const MEETING_HINT_REGEX =
  /(腾讯会议|飞书会议|钉钉会议|Zoom|会议号|航班|高铁|车次|预约|面试|提醒)/i;

function computeFingerprint(normalizedText: string): string {
  let hash = 2166136261;
  for (let i = 0; i < normalizedText.length; i += 1) {
    hash ^= normalizedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${normalizedText.length}:${(hash >>> 0).toString(36)}`;
}

function isNoiseClipboardText(trimmed: string, normalized: string): boolean {
  if (trimmed.length < MIN_CLIPBOARD_LENGTH || trimmed.length > MAX_CLIPBOARD_LENGTH) {
    return true;
  }
  const nonEmptyLines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length > MAX_NON_EMPTY_LINES) {
    return true;
  }
  if (PURE_DIGITS_REGEX.test(normalized)) return true;
  if (PURE_URL_REGEX.test(normalized)) return true;
  if (CODE_SNIPPET_REGEX.test(normalized)) return true;
  return false;
}

/** Detects whether a clipboard string represents an actionable schedule or meeting invite. */
export function detectClipboardSchedule(
  rawText: string,
  optionsOrRefDate?: Date | DetectClipboardOptions,
): ClipboardScheduleDetection | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const normalizedText = trimmed.replace(/\s+/g, ' ').trim();
  if (isNoiseClipboardText(trimmed, normalizedText)) return null;

  const opts =
    optionsOrRefDate instanceof Date ? { referenceDate: optionsOrRefDate } : optionsOrRefDate;

  const parsed = parseQuickAddInput(normalizedText, {
    ...(opts?.referenceDate !== undefined ? { referenceDate: opts.referenceDate } : {}),
    ...(opts?.pmThresholdHour !== undefined ? { pmThresholdHour: opts.pmThresholdHour } : {}),
  });
  const cleanTitle = parsed.cleanTitle.trim();
  const isBatch = parsed.schedules.length >= 2;

  if (isBatch) {
    const hasTimedSlot = parsed.schedules.some((slot) => slot.dueTime !== null);
    if (cleanTitle.length === 0 && !hasTimedSlot) return null;
    return {
      rawText,
      normalizedText,
      fingerprint: computeFingerprint(normalizedText),
      parsed,
      reason: 'batch',
      needsTitle: cleanTitle.length === 0,
    };
  }

  if (cleanTitle.length < 2 || !/[A-Za-z0-9\u4e00-\u9fa5]/.test(cleanTitle)) {
    return null;
  }

  let reason: ClipboardScheduleDetection['reason'] | null = null;
  if (parsed.dueDate !== null || parsed.dueTime !== null) {
    reason = 'datetime';
  } else if (parsed.repeatRule !== null) {
    reason = 'repeat';
  } else if (MEETING_HINT_REGEX.test(normalizedText) && /\d/.test(normalizedText)) {
    reason = 'meeting';
  }

  if (reason === null) return null;

  return {
    rawText,
    normalizedText,
    fingerprint: computeFingerprint(normalizedText),
    parsed,
    reason,
    needsTitle: false,
  };
}

function readSeenList(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CLIPBOARD_SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeSeenList(items: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLIPBOARD_SEEN_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function wasClipboardHandled(fingerprint: string): boolean {
  return readSeenList().includes(fingerprint);
}

export function rememberHandledClipboard(fingerprint: string): void {
  const next = [fingerprint, ...readSeenList().filter((item) => item !== fingerprint)].slice(
    0,
    MAX_SEEN_FINGERPRINTS,
  );
  writeSeenList(next);
}

export function clearHandledClipboardCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CLIPBOARD_SEEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
