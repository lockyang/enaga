import { formatDateIso, type NlpCandidate, type NlpTimeMeta } from './nlpPatterns';
import { DEFAULT_PM_THRESHOLD_HOUR } from './types';

export type MeridiemMode = 'auto' | 'am' | 'pm';

export interface ParsedScheduleSlot {
  id: string;
  dateChipId: string | null;
  timeChipId: string | null;
  dueDate: string;
  dueTime: string | null;
  isAllDay: boolean;
  meridiemInferred: boolean;
  canToggleMeridiem: boolean;
}

export interface ScheduleResolutionResult {
  schedules: ParsedScheduleSlot[];
  resolvedDateByChipId: ReadonlyMap<string, string>;
  resolvedTimeByChipId: ReadonlyMap<string, string>;
  effectiveMeridiem: MeridiemMode;
}

interface RawTimeDecision {
  chipId: string;
  candidate: NlpCandidate;
  hour: number;
  minute: number;
  inferred: boolean;
  ambiguous: boolean;
  canToggle: boolean;
}

export function makeNlpChipId(candidate: NlpCandidate): string {
  return `${candidate.kind}:${candidate.start}:${candidate.rawText}`;
}

export function clampPmThresholdHour(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_PM_THRESHOLD_HOUR;
  return Math.max(0, Math.min(11, Math.floor(value)));
}

function formatHm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = ymd.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + deltaDays));
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hasOverlapWithBase(candidate: NlpCandidate, base: readonly NlpCandidate[]): boolean {
  return base.some((item) => candidate.start < item.end && candidate.end > item.start);
}

/** Keeps date-context-only bare hours (e.g. `3.`, `3点`) only when preceded by a date token. */
export function filterDateContextCandidates(
  input: string,
  candidates: readonly NlpCandidate[],
  resolveFn: (list: NlpCandidate[]) => NlpCandidate[],
): NlpCandidate[] {
  const unconditional = candidates.filter((c) => !c.timeMeta?.requiresDateContext);
  const resolvedBase = resolveFn(unconditional);
  const dateBase = resolvedBase.filter((c) => c.kind === 'date');

  const keptContext = candidates.filter((c) => {
    if (!c.timeMeta?.requiresDateContext) return false;
    if (hasOverlapWithBase(c, resolvedBase)) return false;
    let prevDate: NlpCandidate | null = null;
    for (const d of dateBase) {
      if (d.end <= c.start) prevDate = d;
    }
    if (!prevDate) return false;
    const gap = input.slice(prevDate.end, c.start);
    if (!/^[\s:：,，、-]*$/.test(gap)) return false;
    return !resolvedBase.some((b) => b.start >= prevDate.end && b.end <= c.start);
  });

  return resolveFn([...resolvedBase, ...keptContext]);
}

function canToggleTimeMeta(meta: NlpTimeMeta | undefined): boolean {
  if (!meta) return false;
  if (meta.hasExplicitMeridiem || meta.hasLeadingZero) return false;
  return meta.rawHour >= 1 && meta.rawHour <= 11;
}

function resolveInitialTimeDecision(
  candidate: NlpCandidate,
  effectiveGroupMode: MeridiemMode,
  threshold: number,
  perSlotOverride: 'am' | 'pm' | undefined,
): RawTimeDecision {
  const chipId = makeNlpChipId(candidate);
  const meta = candidate.timeMeta;
  const minute = meta?.minute ?? 0;
  const rawHour = meta?.rawHour ?? 0;
  const toggleable = canToggleTimeMeta(meta);

  if (perSlotOverride !== undefined && toggleable) {
    return {
      chipId,
      candidate,
      hour: perSlotOverride === 'pm' ? rawHour + 12 : rawHour,
      minute,
      inferred: true,
      ambiguous: false,
      canToggle: true,
    };
  }

  if (!meta || !toggleable) {
    return {
      chipId,
      candidate,
      hour: rawHour,
      minute,
      inferred: false,
      ambiguous: false,
      canToggle: false,
    };
  }

  if (effectiveGroupMode === 'pm') {
    return {
      chipId,
      candidate,
      hour: rawHour + 12,
      minute,
      inferred: true,
      ambiguous: false,
      canToggle: true,
    };
  }
  if (effectiveGroupMode === 'am') {
    return {
      chipId,
      candidate,
      hour: rawHour,
      minute,
      inferred: true,
      ambiguous: false,
      canToggle: true,
    };
  }

  if (threshold > 0 && rawHour <= threshold) {
    return {
      chipId,
      candidate,
      hour: rawHour + 12,
      minute,
      inferred: true,
      ambiguous: false,
      canToggle: true,
    };
  }

  return {
    chipId,
    candidate,
    hour: rawHour,
    minute,
    inferred: false,
    ambiguous: threshold > 0,
    canToggle: true,
  };
}

function applyBatchClusterInference(
  decisions: readonly RawTimeDecision[],
  pairedTimeIds: ReadonlySet<string>,
): void {
  const batchDecisions = decisions.filter((d) => pairedTimeIds.has(d.chipId));
  const anchoredHours = batchDecisions
    .filter((d) => !d.ambiguous)
    .map((d) => d.hour + d.minute / 60)
    .sort((a, b) => a - b);

  if (anchoredHours.length === 0) return;
  const mid = Math.floor(anchoredHours.length / 2);
  const median =
    anchoredHours.length % 2 === 1
      ? (anchoredHours[mid] ?? 0)
      : ((anchoredHours[mid - 1] ?? 0) + (anchoredHours[mid] ?? 0)) / 2;

  if (median < 13) return;

  for (const decision of batchDecisions) {
    if (!decision.ambiguous) continue;
    const amVal = decision.hour + decision.minute / 60;
    const pmHour = decision.hour + 12;
    const pmVal = pmHour + decision.minute / 60;
    if (pmHour <= 23 && Math.abs(pmVal - median) < Math.abs(amVal - median)) {
      decision.hour = pmHour;
      decision.inferred = true;
      decision.ambiguous = false;
    }
  }
}

function pairBatchDatesAndTimes(
  input: string,
  dateCandidates: readonly NlpCandidate[],
  timeCandidates: readonly NlpCandidate[],
): Array<{ dateCand: NlpCandidate; timeCand: NlpCandidate | null }> {
  const usedTimeIds = new Set<string>();
  return dateCandidates.map((dateCand, idx) => {
    const nextDateStart = dateCandidates[idx + 1]?.start ?? input.length;
    const paired = timeCandidates.find((t) => {
      const tid = makeNlpChipId(t);
      if (usedTimeIds.has(tid)) return false;
      if (t.start < dateCand.end || t.end > nextDateStart) return false;
      return !input.slice(dateCand.end, t.start).includes('\n');
    });
    if (paired) usedTimeIds.add(makeNlpChipId(paired));
    return { dateCand, timeCand: paired ?? null };
  });
}

function anchorBatchDates(
  pairs: ReadonlyArray<{ dateCand: NlpCandidate; timeCand: NlpCandidate | null }>,
  timeByChipId: ReadonlyMap<string, RawTimeDecision>,
  referenceDate: Date,
): Map<string, string> {
  const anchored = new Map<string, string>();
  const refIso = formatDateIso(referenceDate);
  const refMinutes = referenceDate.getHours() * 60 + referenceDate.getMinutes();

  let prevDateIso: string | null = null;
  for (const pair of pairs) {
    const dateChipId = makeNlpChipId(pair.dateCand);
    let dateIso = pair.dateCand.dateValue ?? refIso;
    const meta = pair.dateCand.dateMeta;
    const timeDecision = pair.timeCand ? timeByChipId.get(makeNlpChipId(pair.timeCand)) : undefined;

    if (meta?.kind === 'weekday' && meta.weekPrefix === 'none') {
      if (prevDateIso === null && dateIso === refIso && timeDecision !== undefined) {
        const slotMinutes = timeDecision.hour * 60 + timeDecision.minute;
        if (slotMinutes < refMinutes) {
          dateIso = addDaysYmd(dateIso, 7);
        }
      }
      while (prevDateIso !== null && dateIso <= prevDateIso) {
        dateIso = addDaysYmd(dateIso, 7);
      }
    }

    anchored.set(dateChipId, dateIso);
    prevDateIso = dateIso;
  }
  return anchored;
}

function buildBatchScheduleResult(params: {
  pairs: ReadonlyArray<{ dateCand: NlpCandidate; timeCand: NlpCandidate | null }>;
  timeByChipId: ReadonlyMap<string, RawTimeDecision>;
  resolvedTimeByChipId: ReadonlyMap<string, string>;
  referenceDate: Date;
  effectiveMeridiem: MeridiemMode;
}): ScheduleResolutionResult {
  const resolvedDateByChipId = anchorBatchDates(
    params.pairs,
    params.timeByChipId,
    params.referenceDate,
  );
  const schedules: ParsedScheduleSlot[] = params.pairs.map((pair) => {
    const dateChipId = makeNlpChipId(pair.dateCand);
    const timeChipId = pair.timeCand ? makeNlpChipId(pair.timeCand) : null;
    const decision = timeChipId ? params.timeByChipId.get(timeChipId) : undefined;
    const dueTime = timeChipId ? (params.resolvedTimeByChipId.get(timeChipId) ?? null) : null;
    return {
      id: dateChipId,
      dateChipId,
      timeChipId,
      dueDate: resolvedDateByChipId.get(dateChipId) ?? formatDateIso(params.referenceDate),
      dueTime,
      isAllDay: dueTime === null,
      meridiemInferred: decision?.inferred ?? false,
      canToggleMeridiem: decision?.canToggle ?? false,
    };
  });
  return {
    schedules,
    resolvedDateByChipId,
    resolvedTimeByChipId: params.resolvedTimeByChipId,
    effectiveMeridiem: params.effectiveMeridiem,
  };
}

function buildSingleScheduleResult(params: {
  dateCandidates: readonly NlpCandidate[];
  timeDecisions: readonly RawTimeDecision[];
  resolvedTimeByChipId: ReadonlyMap<string, string>;
  referenceDate: Date;
  effectiveMeridiem: MeridiemMode;
}): ScheduleResolutionResult {
  const resolvedDateByChipId = new Map<string, string>();
  for (const d of params.dateCandidates) {
    if (d.dateValue) resolvedDateByChipId.set(makeNlpChipId(d), d.dateValue);
  }
  const singleDateCand = params.dateCandidates[0];
  const lastTimeDecision = params.timeDecisions.at(-1);
  const schedules: ParsedScheduleSlot[] = [];
  if (singleDateCand || lastTimeDecision) {
    const dateChipId = singleDateCand ? makeNlpChipId(singleDateCand) : null;
    const timeChipId = lastTimeDecision ? lastTimeDecision.chipId : null;
    const dueTime = timeChipId ? (params.resolvedTimeByChipId.get(timeChipId) ?? null) : null;
    const dueDate =
      (dateChipId ? resolvedDateByChipId.get(dateChipId) : undefined) ??
      formatDateIso(params.referenceDate);
    schedules.push({
      id: dateChipId ?? timeChipId ?? 'single',
      dateChipId,
      timeChipId,
      dueDate,
      dueTime,
      isAllDay: dueTime === null,
      meridiemInferred: lastTimeDecision?.inferred ?? false,
      canToggleMeridiem: lastTimeDecision?.canToggle ?? false,
    });
  }
  return {
    schedules,
    resolvedDateByChipId,
    resolvedTimeByChipId: params.resolvedTimeByChipId,
    effectiveMeridiem: params.effectiveMeridiem,
  };
}

export function resolveMeridiemAndSchedules(params: {
  input: string;
  activeCandidates: readonly NlpCandidate[];
  referenceDate: Date;
  pmThresholdHour?: number | undefined;
  meridiemOverride?: MeridiemMode | undefined;
  slotMeridiemOverrides?: Readonly<Record<string, 'am' | 'pm'>> | undefined;
}): ScheduleResolutionResult {
  const threshold = clampPmThresholdHour(params.pmThresholdHour);
  const directiveMode = params.activeCandidates
    .filter((c) => c.kind === 'meridiem' && c.meridiemValue !== undefined)
    .at(-1)?.meridiemValue;
  const effectiveMeridiem: MeridiemMode =
    params.meridiemOverride && params.meridiemOverride !== 'auto'
      ? params.meridiemOverride
      : (directiveMode ?? 'auto');

  const dateCandidates = params.activeCandidates.filter(
    (c) => c.kind === 'date' && c.dateValue !== undefined,
  );
  const timeCandidates = params.activeCandidates.filter(
    (c) => c.kind === 'time' && c.timeValue !== undefined,
  );

  const candidatePairs =
    dateCandidates.length >= 2
      ? pairBatchDatesAndTimes(params.input, dateCandidates, timeCandidates)
      : [];
  const timedPairsCount = candidatePairs.filter((p) => p.timeCand !== null).length;
  const distinctRawDates = new Set(dateCandidates.map((d) => d.dateValue)).size;
  const isBatch = dateCandidates.length >= 2 && (timedPairsCount >= 2 || distinctRawDates >= 2);
  const pairs = isBatch ? candidatePairs : [];
  const slotIdByTimeChipId = new Map<string, string>();
  const pairedTimeIds = new Set<string>();
  for (const pair of pairs) {
    if (pair.timeCand) {
      const tid = makeNlpChipId(pair.timeCand);
      pairedTimeIds.add(tid);
      slotIdByTimeChipId.set(tid, makeNlpChipId(pair.dateCand));
    }
  }

  const timeDecisions = timeCandidates.map((cand) => {
    const tid = makeNlpChipId(cand);
    const slotKey = slotIdByTimeChipId.get(tid) ?? tid;
    return resolveInitialTimeDecision(
      cand,
      effectiveMeridiem,
      threshold,
      params.slotMeridiemOverrides?.[slotKey],
    );
  });

  if (isBatch && effectiveMeridiem === 'auto' && threshold > 0) {
    applyBatchClusterInference(timeDecisions, pairedTimeIds);
  }

  const timeByChipId = new Map(timeDecisions.map((d) => [d.chipId, d]));
  const resolvedTimeByChipId = new Map<string, string>(
    timeDecisions.map((d) => [d.chipId, formatHm(d.hour, d.minute)]),
  );

  if (isBatch) {
    return buildBatchScheduleResult({
      pairs,
      timeByChipId,
      resolvedTimeByChipId,
      referenceDate: params.referenceDate,
      effectiveMeridiem,
    });
  }

  return buildSingleScheduleResult({
    dateCandidates,
    timeDecisions,
    resolvedTimeByChipId,
    referenceDate: params.referenceDate,
    effectiveMeridiem,
  });
}
