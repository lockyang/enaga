import type { NlpCandidate, NlpTimeMeta } from './nlpPatterns';

const CN_HOUR_MAP: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
};

function formatTimeHm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function makeTimeCandidate(
  m: RegExpExecArray,
  timeValue: string,
  timeMeta: NlpTimeMeta,
): NlpCandidate {
  return {
    kind: 'time',
    rawText: m[0],
    start: m.index,
    end: m.index + m[0].length,
    label: timeValue,
    timeValue,
    timeMeta,
  };
}

function collectTimeMatches(
  input: string,
  pattern: RegExp,
  onMatch: (match: RegExpExecArray) => NlpCandidate | null,
): NlpCandidate[] {
  const results: NlpCandidate[] = [];
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(input);
  while (match !== null) {
    const candidate = onMatch(match);
    if (candidate !== null) results.push(candidate);
    if (match[0].length === 0) pattern.lastIndex += 1;
    match = pattern.exec(input);
  }
  return results;
}

function resolveCnPeriodHour(period: string, rawHour: number): number | null {
  if (rawHour < 0 || rawHour > 23) return null;
  if (
    period === '上午' ||
    period === '早上' ||
    period === '早晨' ||
    period === '清晨' ||
    period === '凌晨'
  ) {
    return rawHour === 12 ? 0 : rawHour;
  }
  if (period === '中午') {
    return rawHour >= 1 && rawHour <= 6 ? rawHour + 12 : rawHour;
  }
  return rawHour >= 1 && rawHour <= 11 ? rawHour + 12 : rawHour;
}

function parseCnHourToken(token: string | undefined): number | null {
  if (token === undefined) return null;
  return CN_HOUR_MAP[token] ?? (/^\d{1,2}$/.test(token) ? Number.parseInt(token, 10) : null);
}

function extractBareAndContextTimes(input: string): NlpCandidate[] {
  const bareCnSuffixMatches = collectTimeMatches(
    input,
    /(?<![\d:：.])(\d{1,2}|十一|十二|[零一二两三四五六七八九十])点(?:(半)|(整)|(\d{1,2})分)/g,
    (m) => {
      const hourToken = m[1] ?? '';
      const rawHour = parseCnHourToken(hourToken);
      if (rawHour === null || rawHour < 0 || rawHour > 23) return null;
      const minute = m[2] === '半' ? 30 : m[4] !== undefined ? Number.parseInt(m[4], 10) : 0;
      if (minute < 0 || minute > 59) return null;
      return makeTimeCandidate(m, formatTimeHm(rawHour, minute), {
        rawHour,
        minute,
        hasExplicitMeridiem: false,
        hasLeadingZero: /^\d{2}$/.test(hourToken) && hourToken.startsWith('0'),
      });
    },
  );

  const dateContextHourMatches = collectTimeMatches(
    input,
    /(?<![\d:：.a-zA-Z¥￥$€£])(\d{1,2})(?:[.。](?!\d)|点(?![半整\d分]))(?!\s*(?:am|pm|RMB|USD|CNY|kg|km|cm|mm|mg|ml|gb|mb|kb|px|em|rem)\b)(?!\s*(?:元|块|毛|角|分钱|美元|人民币|小时|分钟|秒|%|％))/gi,
    (m) => {
      const hourToken = m[1] ?? '';
      const rawHour = Number.parseInt(hourToken, 10);
      if (rawHour < 0 || rawHour > 23) return null;
      return makeTimeCandidate(m, formatTimeHm(rawHour, 0), {
        rawHour,
        minute: 0,
        hasExplicitMeridiem: false,
        hasLeadingZero: hourToken.length === 2 && hourToken.startsWith('0'),
        requiresDateContext: true,
      });
    },
  );

  return [...bareCnSuffixMatches, ...dateContextHourMatches];
}

export function extractTimeCandidates(input: string): NlpCandidate[] {
  const cnMatches = collectTimeMatches(
    input,
    /(上午|早上|早晨|清晨|凌晨|中午|下午|傍晚|晚上|今晚)\s*(\d{1,2}|十一|十二|[零一二两三四五六七八九十])点(?:(半)|(整)|(\d{1,2})分)?/g,
    (m) => {
      const period = m[1];
      const parsedHour = parseCnHourToken(m[2]);
      if (period === undefined || parsedHour === null) return null;
      const hour = resolveCnPeriodHour(period, parsedHour);
      if (hour === null) return null;
      const minute = m[3] === '半' ? 30 : m[5] !== undefined ? Number.parseInt(m[5], 10) : 0;
      if (minute < 0 || minute > 59) return null;
      return makeTimeCandidate(m, formatTimeHm(hour, minute), {
        rawHour: hour,
        minute,
        hasExplicitMeridiem: true,
        hasLeadingZero: false,
      });
    },
  );

  const cnNumericMatches = collectTimeMatches(
    input,
    /(上午|早上|早晨|清晨|凌晨|中午|下午|傍晚|晚上|今晚)\s*(\d{1,2})[:：.](\d{2})(?![\d:.%])(?!\s*(?:元|块|毛|角|分钱|美元|人民币|RMB|USD|CNY|kg|km|cm|mm|mg|ml|gb|mb|kb|px|em|rem)\b)/gi,
    (m) => {
      const period = m[1];
      if (period === undefined) return null;
      const rawHour = Number.parseInt(m[2] ?? '', 10);
      const minute = Number.parseInt(m[3] ?? '', 10);
      const hour = resolveCnPeriodHour(period, rawHour);
      if (hour === null || minute < 0 || minute > 59) return null;
      return makeTimeCandidate(m, formatTimeHm(hour, minute), {
        rawHour: hour,
        minute,
        hasExplicitMeridiem: true,
        hasLeadingZero: false,
      });
    },
  );

  const amPmMatches = collectTimeMatches(
    input,
    /(?<![\d:.])(\d{1,2})(?:[:：.](\d{2}))?\s*(am|pm)\b/gi,
    (m) => {
      const rawHour = Number.parseInt(m[1] ?? '', 10);
      const rawMinute = m[2] !== undefined ? Number.parseInt(m[2], 10) : 0;
      const meridiem = m[3]?.toLowerCase();
      if (rawHour < 1 || rawHour > 12 || rawMinute < 0 || rawMinute > 59) return null;
      const hour =
        meridiem === 'pm' ? (rawHour === 12 ? 12 : rawHour + 12) : rawHour === 12 ? 0 : rawHour;
      return makeTimeCandidate(m, formatTimeHm(hour, rawMinute), {
        rawHour: hour,
        minute: rawMinute,
        hasExplicitMeridiem: true,
        hasLeadingZero: false,
      });
    },
  );

  const hmMatches = collectTimeMatches(
    input,
    /(?<![\d:.a-zA-Z¥￥$€£])(\d{1,2})[:：.](\d{2})(?![\d:.%])(?!\s*(?:am|pm|RMB|USD|CNY|kg|km|cm|mm|mg|ml|gb|mb|kb|px|em|rem)\b)(?!\s*(?:元|块|毛|角|分钱|美元|人民币))/gi,
    (m) => {
      const hourToken = m[1] ?? '';
      const hour = Number.parseInt(hourToken, 10);
      const minute = Number.parseInt(m[2] ?? '', 10);
      if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
      return makeTimeCandidate(m, formatTimeHm(hour, minute), {
        rawHour: hour,
        minute,
        hasExplicitMeridiem: false,
        hasLeadingZero: hourToken.length === 2 && hourToken.startsWith('0'),
      });
    },
  );

  return [
    ...cnMatches,
    ...cnNumericMatches,
    ...amPmMatches,
    ...hmMatches,
    ...extractBareAndContextTimes(input),
  ];
}
