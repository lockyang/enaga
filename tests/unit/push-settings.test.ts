import { afterEach, describe, expect, it } from 'vitest';
import {
  formatTestResult,
  isChannelDraftDirty,
} from '../../src/features/settings/pushSettingsHelpers';
import { setRuntimeLocale } from '../../src/i18n';
import type { PushChannelConfig } from '../../src/pwa/pushClient';

const BASE_CONFIG: PushChannelConfig = {
  webPushEnabled: true,
  barkEnabled: false,
  barkUrl: 'https://api.day.app/existing',
  webhookEnabled: false,
  webhookUrl: '',
  quietEnabled: false,
  quietStart: '23:00',
  quietEnd: '08:00',
  timeZone: 'UTC',
};

describe('pushSettingsHelpers', () => {
  afterEach(() => {
    setRuntimeLocale('en');
  });

  it('formats test push results clearly in zh-CN and en', () => {
    setRuntimeLocale('zh-CN');
    expect(
      formatTestResult({
        webPushSent: 2,
        webPushPruned: 1,
        barkOk: true,
        webhookOk: null,
      }),
    ).toBe('Web Push 2 台成功（清理 1 个失效订阅） · Bark 成功 · Webhook 未启用');

    expect(
      formatTestResult({
        webPushSent: 0,
        webPushPruned: 0,
        barkOk: null,
        webhookOk: null,
      }),
    ).toBe('Web Push 未发送 · Bark 未启用 · Webhook 未启用');

    expect(
      formatTestResult({
        webPushSent: 0,
        webPushPruned: 0,
        webPushFailed: 1,
        webPushError: 'Push service HTTP 502',
        barkOk: false,
        barkError: 'Bark error 400',
        webhookOk: false,
      }),
    ).toBe(
      'Web Push 1 台失败 (Push service HTTP 502) · Bark 失败（Bark error 400） · Webhook 失败',
    );

    setRuntimeLocale('en');
    expect(
      formatTestResult({
        webPushSent: 0,
        webPushPruned: 0,
        webPushFailed: 2,
        webPushError: 'TypeError',
        barkOk: false,
        barkError: 'Channel HTTP 400',
        webhookOk: true,
      }),
    ).toBe('Web Push: 2 failed (TypeError) · Bark Failed (Channel HTTP 400) · Webhook OK');
  });

  it('detects dirty channel drafts accurately', () => {
    expect(
      isChannelDraftDirty(
        { barkEnabled: false, barkUrl: '', webhookEnabled: false, webhookUrl: '' },
        null,
      ),
    ).toBe(false);
    expect(
      isChannelDraftDirty(
        {
          barkEnabled: false,
          barkUrl: 'https://api.day.app/abc',
          webhookEnabled: false,
          webhookUrl: '',
        },
        null,
      ),
    ).toBe(true);
    expect(
      isChannelDraftDirty(
        {
          barkEnabled: false,
          barkUrl: '  https://api.day.app/existing  ',
          webhookEnabled: false,
          webhookUrl: '',
        },
        BASE_CONFIG,
      ),
    ).toBe(false);
    expect(
      isChannelDraftDirty(
        {
          barkEnabled: true,
          barkUrl: 'https://api.day.app/existing',
          webhookEnabled: false,
          webhookUrl: '',
        },
        BASE_CONFIG,
      ),
    ).toBe(true);
    expect(
      isChannelDraftDirty(
        {
          barkEnabled: false,
          barkUrl: 'https://api.day.app/existing',
          webhookEnabled: false,
          webhookUrl: 'https://hooks.example.com/a',
        },
        BASE_CONFIG,
      ),
    ).toBe(true);
  });
});
