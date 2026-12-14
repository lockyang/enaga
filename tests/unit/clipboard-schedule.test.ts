import { describe, expect, it } from 'vitest';
import { detectClipboardSchedule } from '../../src/core/clipboardSchedule';

const REF_DATE = new Date(2026, 11, 10, 9, 0, 0);

describe('detectClipboardSchedule', () => {
  it('detects date + xx.xx time schedules and repeat rules', () => {
    const dt = detectClipboardSchedule('  明天 15.30 产品评审 #工作  ', REF_DATE);
    expect(dt).not.toBeNull();
    expect(dt?.reason).toBe('datetime');
    expect(dt?.parsed.cleanTitle).toBe('产品评审');
    expect(dt?.parsed.dueDate).toBe('2026-12-11');
    expect(dt?.parsed.dueTime).toBe('15:30');
    expect(dt?.parsed.tagNames).toEqual(['工作']);

    const cnTime = detectClipboardSchedule('下午3.30 对齐需求', REF_DATE);
    expect(cnTime?.reason).toBe('datetime');
    expect(cnTime?.parsed.dueTime).toBe('15:30');

    const repeat = detectClipboardSchedule('每周五 18.00 发周报', REF_DATE);
    expect(repeat?.reason).toBe('datetime');
    expect(repeat?.parsed.repeatRule?.freq).toBe('WEEKLY');

    const repeatOnly = detectClipboardSchedule('每天 喝水打卡', REF_DATE);
    expect(repeatOnly?.reason).toBe('repeat');
  });

  it('detects meeting invites with conference IDs even without explicit date keywords', () => {
    const meeting = detectClipboardSchedule('腾讯会议 123-456-789 需求讨论', REF_DATE);
    expect(meeting).not.toBeNull();
    expect(meeting?.reason).toBe('meeting');
    expect(meeting?.parsed.cleanTitle).toBe('腾讯会议 123-456-789 需求讨论');
  });

  it('detects weekly multi-slot schedules with or without title and respects pmThresholdHour', () => {
    const sundayNight = new Date(2026, 11, 13, 21, 45, 0);
    const untitledBatch = detectClipboardSchedule(
      '周一 3. 周二6.30 周四4.30 周日7.30',
      sundayNight,
    );
    expect(untitledBatch).not.toBeNull();
    expect(untitledBatch?.reason).toBe('batch');
    expect(untitledBatch?.needsTitle).toBe(true);
    expect(untitledBatch?.parsed.schedules.map((s) => `${s.dueDate} ${s.dueTime}`)).toEqual([
      '2026-12-14 15:00',
      '2026-12-15 18:30',
      '2026-12-17 16:30',
      '2026-12-20 19:30',
    ]);

    const titledBatch = detectClipboardSchedule('钢琴课 周一 3. 周二6.30 +am', {
      referenceDate: sundayNight,
      pmThresholdHour: 7,
    });
    expect(titledBatch?.reason).toBe('batch');
    expect(titledBatch?.needsTitle).toBe(false);
    expect(titledBatch?.parsed.cleanTitle).toBe('钢琴课');
    expect(titledBatch?.parsed.schedules.map((s) => s.dueTime)).toEqual(['03:00', '06:30']);

    const customThresh = detectClipboardSchedule('明天 6.30 晨练', {
      referenceDate: sundayNight,
      pmThresholdHour: 5,
    });
    expect(customThresh?.parsed.dueTime).toBe('06:30');
  });

  it('rejects noise such as bare timestamps, OTP codes, URLs, code snippets, and long multi-line text', () => {
    expect(detectClipboardSchedule('2026-12-12 15:30', REF_DATE)).toBeNull();
    expect(detectClipboardSchedule('482910', REF_DATE)).toBeNull();
    expect(detectClipboardSchedule('https://example.com/meeting/12345', REF_DATE)).toBeNull();
    expect(detectClipboardSchedule('const x = () => { return 1; };', REF_DATE)).toBeNull();
    expect(detectClipboardSchedule('ab', REF_DATE)).toBeNull();
    expect(
      detectClipboardSchedule('line1\nline2\nline3\nline4\nline5\nline6', REF_DATE),
    ).toBeNull();
  });
});
