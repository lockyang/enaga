import type { GuideTabId } from '../../state/appStore';
import type { OnboardingTipId } from './onboardingStorage';

export interface QuickTryExample {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly input: string;
}

export interface NlpSyntaxItem {
  readonly token: string;
  readonly hint: string;
  readonly example: string;
}

export interface NlpSyntaxGroup {
  readonly id: string;
  readonly title: string;
  readonly items: readonly NlpSyntaxItem[];
}

export interface ShortcutItem {
  readonly keys: readonly string[];
  readonly action: string;
  readonly scope: string;
}

export interface GestureItem {
  readonly title: string;
  readonly detail: string;
}

export interface V2TipMeta {
  readonly text: string;
  readonly guideTab: GuideTabId;
}

export const QUICK_TRY_EXAMPLES: readonly QuickTryExample[] = [
  {
    id: 'nlp-basic',
    label: '自然语言拆解',
    description: '日期 + 时间 + 标签 + 优先级',
    input: '明天 15:00 提交周报 #工作 !高',
  },
  {
    id: 'nlp-repeat',
    label: '重复周期任务',
    description: '每周固定日期自动续期',
    input: '每周五 17:00 整理本周待办 #复盘',
  },
  {
    id: 'nlp-batch',
    label: '批量日程拆条',
    description: '一行排入多天时段（+pm 指定下午）',
    input: '钢琴课 周一 3. 周二 6.30 +pm',
  },
  {
    id: 'nlp-en',
    label: '英文混合语法',
    description: '支持英文日期与清单归类',
    input: 'Buy milk tomorrow 3pm #errands !2 ~Home',
  },
];

export const NLP_SYNTAX_GROUPS: readonly NlpSyntaxGroup[] = [
  {
    id: 'dates',
    title: '日期与相对时间',
    items: [
      { token: '今天 / 明天 / 后天', hint: '相对日期', example: '明天 整理桌面' },
      { token: '下周一 / 周五 / 月底', hint: '星期或月末', example: '下周一 项目评审' },
      {
        token: 'tomorrow / next fri / in 3 days',
        hint: '英文日期',
        example: 'in 3 days Submit report',
      },
    ],
  },
  {
    id: 'times-batch',
    title: '时刻与批量日程',
    items: [
      { token: '15:00 / 下午3点半 / 3pm', hint: '具体时间', example: '今天 下午3点半 喝咖啡' },
      { token: '周一 3. 周二 6.30', hint: '一次拆分多天任务', example: '游泳 周一 3. 周四 6.30' },
      { token: '+pm / +am', hint: '强制指定上/下午', example: '私教课 周三 5. +pm' },
    ],
  },
  {
    id: 'metadata',
    title: '优先级 · 标签 · 清单 · 重复',
    items: [
      { token: '!高 / !中 / !低 / !1..3', hint: '设置优先级', example: '今天 处理报销 !高' },
      { token: '#标签名', hint: '绑定或新建标签', example: '买牛奶 #生活' },
      { token: '~清单名', hint: '归入指定清单', example: '准备PPT ~工作' },
      { token: '每天 / 每周五 / every week', hint: '设置重复规则', example: '每天 08:30 吃维生素' },
      {
        token: '每年农历八月十五 / 农历腊月廿九',
        hint: '农历日期与重复',
        example: '每年农历八月十五 家庭聚餐',
      },
    ],
  },
];

export const DESKTOP_SHORTCUTS: readonly ShortcutItem[] = [
  { keys: ['N', 'Q'], action: '聚焦快速添加输入框', scope: '全局（非输入态）' },
  { keys: ['⌘K', 'Ctrl+K'], action: '打开全局快速搜索', scope: '全局' },
  { keys: ['↑ / ↓', 'J / K'], action: '上下切换选中任务', scope: '任务列表' },
  { keys: ['Space', 'X'], action: '完成或取消完成选中任务', scope: '选中任务' },
  { keys: ['3 / 2 / 1 / 0'], action: '设为高 / 中 / 低 / 无优先级', scope: '选中任务' },
  { keys: ['T / M'], action: '快速改期到今天 / 明天', scope: '选中任务' },
  { keys: ['Backspace', 'Del'], action: '将选中任务移入垃圾桶', scope: '选中任务' },
  { keys: ['⌘,', 'Ctrl+,'], action: '打开设置与同步中心', scope: '全局' },
  { keys: ['?'], action: '打开使用指南与快捷键', scope: '全局（非输入态）' },
  { keys: ['Esc'], action: '关闭浮层或取消当前选中', scope: '全局' },
];

export const MOBILE_GESTURES: readonly GestureItem[] = [
  {
    title: '右下角悬浮按钮（+）与剪贴板按钮',
    detail: '点击 + 呼出贴合软键盘的快速添加面板；上方剪贴板按钮可一键识别复制的聊天日程。',
  },
  {
    title: '左滑任务行（>24px 边缘防误触）',
    detail: '从列表行中间向左轻滑可快捷改期到今天/明天或删除；靠近屏幕左右边缘保留系统返回手势。',
  },
  {
    title: '列表下拉触发云同步',
    detail: '在任务列表顶部向下拉动可立即触发 Google Drive 双向同步。',
  },
  {
    title: '左上角菜单 / 左侧导航抽屉',
    detail: '收起与展开智能清单、自定义文件夹、标签，底部可直接切换主题、打开指南或设置。',
  },
];

export const V2_VIEW_TIPS: Record<Exclude<OnboardingTipId, 'welcomeCard'>, V2TipMeta> = {
  calendar: {
    text: '可将「未排期」抽屉里的任务拖入日期或时间轴排期，拖动日程边缘可调整时长。',
    guideTab: 'quickstart',
  },
  eisenhower: {
    text: '按「重要度 × 紧急度」自动归类，将任务跨象限拖拽即可同步更新优先级与截止日期。',
    guideTab: 'quickstart',
  },
  pomodoro: {
    text: '支持关联具体任务并开启环境白噪音；切换后台或刷新后会自动按时间戳校准倒计时。',
    guideTab: 'quickstart',
  },
  habits: {
    text: '每日打卡后会自动累积连续天数（Streak），下方热力图直观呈现月度与年度坚持记录。',
    guideTab: 'quickstart',
  },
};
