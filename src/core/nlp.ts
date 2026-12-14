import {
  extractAllCandidates,
  formatDateIso,
  type NlpCandidate,
  type NlpChipKind,
} from './nlpPatterns';
import {
  filterDateContextCandidates,
  makeNlpChipId,
  resolveMeridiemAndSchedules,
  type MeridiemMode,
  type ParsedScheduleSlot,
} from './nlpScheduleBatch';
import type { Priority, RepeatRule } from './types';

export type { MeridiemMode, NlpChipKind, ParsedScheduleSlot };

export type NlpChip = {
  id: string;
  kind: NlpChipKind;
  rawText: string;
  start: number;
  end: number;
  label: string;
};

export type NlpParseOptions = {
  referenceDate?: Date;
  dismissedChipIds?: ReadonlySet<string>;
  pmThresholdHour?: number | undefined;
  meridiemOverride?: MeridiemMode | undefined;
  slotMeridiemOverrides?: Readonly<Record<string, 'am' | 'pm'>> | undefined;
};

export type NlpParseResult = {
  cleanTitle: string;
  chips: NlpChip[];
  dueDate: string | null;
  dueTime: string | null;
  isAllDay: boolean;
  priority: Priority | null;
  tagNames: string[];
  listName: string | null;
  repeatRule: RepeatRule | null;
  schedules: ParsedScheduleSlot[];
  meridiemDirective: 'am' | 'pm' | null;
  effectiveMeridiem: MeridiemMode;
};

const KIND_PRIORITY: Record<NlpChipKind, number> = {
  tag: 0,
  list: 1,
  meridiem: 2,
  repeat: 3,
  priority: 4,
  date: 5,
  time: 6,
};

function resolveNonOverlapping(candidates: NlpCandidate[]): NlpCandidate[] {
  const sorted = candidates.toSorted((a, b) => {
    if (a.start !== b.start) {
      return a.start - b.start;
    }
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) {
      return lenDiff;
    }
    return KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
  });

  const selected: NlpCandidate[] = [];
  let cursorEnd = 0;
  for (const candidate of sorted) {
    if (candidate.start >= cursorEnd) {
      selected.push(candidate);
      cursorEnd = candidate.end;
    }
  }
  return selected;
}

function buildCleanTitle(input: string, activeChips: readonly NlpChip[]): string {
  if (activeChips.length === 0) {
    return input.replace(/\s+/g, ' ').trim();
  }
  const parts: string[] = [];
  let cursor = 0;
  for (const chip of activeChips) {
    if (chip.start > cursor) {
      parts.push(input.slice(cursor, chip.start));
    }
    cursor = chip.end;
  }
  if (cursor < input.length) {
    parts.push(input.slice(cursor));
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

export function parseQuickAddInput(input: string, options?: NlpParseOptions): NlpParseResult {
  const referenceDate = options?.referenceDate ?? new Date();
  const dismissedChipIds = options?.dismissedChipIds;

  const candidates = filterDateContextCandidates(
    input,
    extractAllCandidates(input, referenceDate),
    resolveNonOverlapping,
  );

  const activeCandidates: NlpCandidate[] = [];
  for (const candidate of candidates) {
    const id = makeNlpChipId(candidate);
    if (!dismissedChipIds?.has(id)) {
      activeCandidates.push(candidate);
    }
  }

  const resolved = resolveMeridiemAndSchedules({
    input,
    activeCandidates,
    referenceDate,
    pmThresholdHour: options?.pmThresholdHour,
    meridiemOverride: options?.meridiemOverride,
    slotMeridiemOverrides: options?.slotMeridiemOverrides,
  });

  const chips: NlpChip[] = activeCandidates.map((candidate) => {
    const id = makeNlpChipId(candidate);
    const label =
      candidate.kind === 'date'
        ? (resolved.resolvedDateByChipId.get(id) ?? candidate.label)
        : candidate.kind === 'time'
          ? (resolved.resolvedTimeByChipId.get(id) ?? candidate.label)
          : candidate.label;
    return {
      id,
      kind: candidate.kind,
      rawText: candidate.rawText,
      start: candidate.start,
      end: candidate.end,
      label,
    };
  });

  let explicitDate: string | null = null;
  let dueTime: string | null = null;
  let priority: Priority | null = null;
  const tagNames: string[] = [];
  let listName: string | null = null;
  let repeatRule: RepeatRule | null = null;
  let meridiemDirective: 'am' | 'pm' | null = null;

  for (const candidate of activeCandidates) {
    const id = makeNlpChipId(candidate);
    if (candidate.kind === 'date' && candidate.dateValue !== undefined) {
      explicitDate = resolved.resolvedDateByChipId.get(id) ?? candidate.dateValue;
    } else if (candidate.kind === 'time' && candidate.timeValue !== undefined) {
      dueTime = resolved.resolvedTimeByChipId.get(id) ?? candidate.timeValue;
    } else if (candidate.kind === 'priority' && candidate.priorityValue !== undefined) {
      priority = candidate.priorityValue;
    } else if (candidate.kind === 'tag' && candidate.tagValue !== undefined) {
      if (!tagNames.includes(candidate.tagValue)) {
        tagNames.push(candidate.tagValue);
      }
    } else if (candidate.kind === 'list' && candidate.listValue !== undefined) {
      listName = candidate.listValue;
    } else if (candidate.kind === 'repeat' && candidate.repeatValue !== undefined) {
      repeatRule = candidate.repeatValue;
    } else if (candidate.kind === 'meridiem' && candidate.meridiemValue !== undefined) {
      meridiemDirective = candidate.meridiemValue;
    }
  }

  const firstBatch = resolved.schedules.length >= 2 ? resolved.schedules[0] : undefined;
  const finalDueTime = firstBatch ? firstBatch.dueTime : dueTime;
  const isAllDay = finalDueTime === null;
  const finalDueDate = firstBatch
    ? firstBatch.dueDate
    : (explicitDate ?? (finalDueTime !== null ? formatDateIso(referenceDate) : null));
  const cleanTitle = buildCleanTitle(input, chips);

  return {
    cleanTitle,
    chips,
    dueDate: finalDueDate,
    dueTime: finalDueTime,
    isAllDay,
    priority,
    tagNames,
    listName,
    repeatRule,
    schedules: resolved.schedules,
    meridiemDirective,
    effectiveMeridiem: resolved.effectiveMeridiem,
  };
}
