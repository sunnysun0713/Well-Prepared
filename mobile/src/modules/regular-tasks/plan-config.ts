/**
 * 规律计划录入页(新建 / 修改计划)的配置计算:
 * 每日新学 / 复习策略(动态复习 / 多轮复习)→ 计划任务组与每天目标。
 */
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import {
  completedInGroup,
  isStudyDayKey,
  MAX_PROTECT_CARDS,
  studyDayCount,
} from './plan';
import type {
  PlanDayContent,
  RegularGroup,
  RegularPlan,
  ReviewStrategy,
} from './types';

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

/** 艾宾浩斯标准复习间隔(学习日偏移:第 1/2/4/7/15 个学习日复习之前的新学) */
const EBBINGHAUS_INTERVALS = [1, 2, 4, 7, 15] as const;

/** 每组包含的进度数量:单词计划按 10 词一组,其它单位 1 个一组 */
export function perGroupUnits(unitLabel: string): number {
  return unitLabel === '词' ? 10 : 1;
}

/**
 * 每日数量候选项:按每组数量递增,最多 maxCount 档。
 * 例如 739 词 / 每组 10 词 → 10、20 … 400 词。
 */
export function buildAmountOptions(
  totalAmount: number,
  perGroup: number,
  maxCount = 40,
): number[] {
  const totalGroups = Math.max(1, Math.ceil(Math.max(1, totalAmount) / perGroup));
  const groupCount = Math.min(maxCount, Math.max(5, totalGroups));
  return Array.from({ length: groupCount }, (_, i) => (i + 1) * perGroup);
}

/** 取候选项里最接近 value 的一档 */
export function nearestAmount(value: number, options: number[]): number {
  if (options.length === 0) return value;
  return options.reduce(
    (best, option) => (Math.abs(option - value) < Math.abs(best - value) ? option : best),
    options[0],
  );
}

function newGroupOf(plan: RegularPlan): RegularGroup | undefined {
  return plan.groups.find((group) => group.label.includes('新')) ?? plan.groups[0];
}

function reviewGroupOf(plan: RegularPlan): RegularGroup | undefined {
  return plan.groups.find((group) => group.label.includes('复')) ?? plan.groups[1];
}

/** 某任务组累计完成的进度量 */
export function completedUnitsOfGroup(plan: RegularPlan, group: RegularGroup): number {
  let units = 0;
  for (const key of Object.keys(plan.progress)) {
    if (!isStudyDayKey(plan, key)) continue;
    units += completedInGroup(plan, key, group) * group.unitsEach;
  }
  return units;
}

/** 旧计划没有 totalAmount 时,用新学组的每日量 × 学习天数推算总范围 */
export function planTotalAmount(plan: RegularPlan): number {
  if (plan.totalAmount != null && plan.totalAmount > 0) return plan.totalAmount;
  const group = newGroupOf(plan);
  if (!group) return 1;
  const perDay = Math.max(1, group.dailyAmount) * Math.max(1, group.unitsEach);
  return Math.max(1, perDay * Math.max(1, studyDayCount(plan)));
}

/** 已学:新学组累计完成的进度量(封顶在计划总量内) */
export function learnedUnits(plan: RegularPlan): number {
  const group = newGroupOf(plan);
  if (!group) return 0;
  return Math.min(planTotalAmount(plan), completedUnitsOfGroup(plan, group));
}

/** 已掌握:复习组累计完成的进度量,不会超过已学 */
export function masteredUnits(plan: RegularPlan): number {
  const group = reviewGroupOf(plan);
  if (!group) return 0;
  return Math.min(learnedUnits(plan), completedUnitsOfGroup(plan, group));
}

/** 从已有计划还原录入页的初始配置 */
export function planConfigFromPlan(plan: RegularPlan): PlanConfigValues {
  const newGroup = newGroupOf(plan);
  return {
    title: plan.title,
    totalAmount: planTotalAmount(plan),
    unitLabel: plan.unitLabel || '词',
    dailyNew: newGroup ? Math.max(1, newGroup.dailyAmount * newGroup.unitsEach) : 30,
    reviewStrategy:
      plan.reviewStrategy === 'dynamic'
        ? 'dynamic'
        : plan.reviewStrategy === 'multi_round'
          ? 'multi_round'
          : plan.memoryMode === 'ebbinghaus'
            ? 'dynamic'
            : 'multi_round',
    memoryRounds: Math.max(1, Math.min(20, plan.memoryRounds ?? 1)),
  };
}

/** 录入页表单值 */
export interface PlanConfigValues {
  title: string;
  totalAmount: number;
  unitLabel: string;
  /** 每日新学数量(词 / 页 / 题 …) */
  dailyNew: number;
  reviewStrategy: ReviewStrategy;
  /** 多轮复习的轮数:一轮即复习一遍,每份内容共复习「轮数」遍 */
  memoryRounds: number;
}

export interface BuildPlanParams extends PlanConfigValues {
  startDateKey: string;
  weekdays: number[];
  /** 学习内容照片(data URI);传入时覆盖旧照片,空数组表示清空 */
  scopeImages?: string[];
  /** 时间照片(课表/作息图);传入时覆盖旧照片,空数组表示清空 */
  timeImages?: string[];
  /** 对时间安排的一次性要求;空串表示清空 */
  timeNote?: string;
  /** 对学习内容的一次性要求;空串表示清空(按当前记忆模式存入 memoryNotes) */
  contentNote?: string;
  /** AI 生成的每日内容副标题(按学习日顺序) */
  dayContents?: PlanDayContent[];
  /** 已存在的计划:保留 id、打卡记录与保护卡 */
  plan?: RegularPlan | null;
}

interface BuiltSchedule {
  groups: RegularGroup[];
  dayTargets: Record<string, Record<string, number>>;
  durationDays: number;
}

/**
 * 按配置排出每天的新学 / 复习组数:
 * - 新学按每日量推进,最后一天可少一组;
 * - 动态复习按艾宾浩斯 1/2/4/7/15 个学习日间隔安排到期复习;
 * - 多轮复习:一轮即复习一遍,每份内容在学完后的每个学习日各复习一遍,共复习「轮数」遍。
 */
export function buildPlanSchedule(params: BuildPlanParams): BuiltSchedule {
  const perGroup = perGroupUnits(params.unitLabel);
  const totalGroups = Math.max(1, Math.ceil(Math.max(1, params.totalAmount) / perGroup));
  const newPerDay = Math.max(1, Math.ceil(Math.max(perGroup, params.dailyNew) / perGroup));
  const rounds = Math.max(1, Math.min(20, Math.round(params.memoryRounds)));
  const weekdays = params.weekdays.length > 0 ? params.weekdays : ALL_WEEKDAYS;
  const start = parseDateKey(params.startDateKey) ?? new Date();
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());

  // 学习日与每天新学组数(总量学完即止)
  const dates: Date[] = [];
  const newGroupsOfDay: number[] = [];
  let remaining = totalGroups;
  for (let i = 0; i < 3650 && remaining > 0; i += 1) {
    const date = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
    if (!weekdays.includes(date.getDay())) continue;
    const amount = Math.min(newPerDay, remaining);
    dates.push(date);
    newGroupsOfDay.push(amount);
    remaining -= amount;
  }
  if (dates.length === 0) {
    dates.push(startDay);
    newGroupsOfDay.push(totalGroups);
  }

  const reviewGroupsOfDay: number[] = [];
  if (params.reviewStrategy === 'multi_round') {
    // 多轮复习:一轮即复习一遍,复习前「轮数」个学习日学过的内容,每份内容滚动复习「轮数」遍
    for (let index = 0; index < dates.length; index += 1) {
      let due = 0;
      for (let back = 1; back <= rounds; back += 1) {
        const source = index - back;
        if (source >= 0) due += newGroupsOfDay[source];
      }
      // 首日没有前序内容时安排 1 组初记巩固
      reviewGroupsOfDay.push(Math.min(99, Math.max(1, due)));
    }
  } else {
    for (let index = 0; index < dates.length; index += 1) {
      let due = 0;
      for (const gap of EBBINGHAUS_INTERVALS) {
        const source = index - gap;
        if (source >= 0) due += newGroupsOfDay[source];
      }
      // 首日没有到期内容时安排 1 组即时回顾
      reviewGroupsOfDay.push(Math.min(99, Math.max(1, due)));
    }
  }

  const avgReview = Math.max(
    1,
    Math.min(
      99,
      Math.round(
        reviewGroupsOfDay.reduce((sum, count) => sum + count, 0) / reviewGroupsOfDay.length,
      ),
    ),
  );

  const dayTargets: Record<string, Record<string, number>> = {};
  dates.forEach((date, index) => {
    dayTargets[dateKeyOf(date)] = {
      'group-1': newGroupsOfDay[index],
      'group-2': reviewGroupsOfDay[index],
    };
  });

  // 副标题数量即组数:AI 给出的每日副标题数组长度覆盖当天任务组数
  params.dayContents?.forEach((content, index) => {
    const date = dates[index];
    if (!date) return;
    const key = dateKeyOf(date);
    const targets = dayTargets[key];
    if (!targets) return;
    if (content.newTexts?.length) {
      targets['group-1'] = Math.min(99, content.newTexts.length);
    }
    if (content.reviewTexts?.length) {
      targets['group-2'] = Math.min(99, content.reviewTexts.length);
    }
  });

  const groups: RegularGroup[] = [
    { id: 'group-1', label: '新学', dailyAmount: newPerDay, unitsEach: perGroup },
    { id: 'group-2', label: '复习', dailyAmount: avgReview, unitsEach: perGroup },
  ];

  const lastDate = dates[dates.length - 1];
  const durationDays = Math.max(
    1,
    Math.round((lastDate.getTime() - startDay.getTime()) / 86_400_000) + 1,
  );

  return { groups, dayTargets, durationDays };
}

function newPlanId(): string {
  return `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** 用录入页配置生成/更新一份计划(已有计划保留打卡记录与保护卡) */
export function buildRegularPlan(params: BuildPlanParams): RegularPlan {
  const existing = params.plan ?? null;
  const schedule = buildPlanSchedule(params);
  const title = params.title.trim().slice(0, 16) || '学习计划';
  const unitLabel = params.unitLabel.slice(0, 4) || '项';
  const totalAmount = Math.max(1, Math.round(params.totalAmount));
  const dynamic = params.reviewStrategy === 'dynamic';
  const rounds = Math.max(1, Math.min(20, Math.round(params.memoryRounds)));
  // 内容一次性要求按记忆模式归档;清空时删掉当前模式的备注
  const memoryNotes = { ...(existing?.memoryNotes ?? {}) };
  const contentNote = params.contentNote?.trim() ?? '';
  const mode = dynamic ? 'ebbinghaus' : 'multi_round';
  if (contentNote) memoryNotes[mode] = contentNote.slice(0, 300);
  else delete memoryNotes[mode];
  return {
    id: existing?.id ?? newPlanId(),
    title,
    summary: `${params.dailyNew}${unitLabel}/天 · ${dynamic ? '动态复习' : `多轮复习 ${rounds} 轮`} · 共 ${totalAmount}${unitLabel}`,
    startDateKey: params.startDateKey,
    durationDays: schedule.durationDays,
    weekdays: params.weekdays.length > 0 ? [...params.weekdays] : [...ALL_WEEKDAYS],
    unitLabel,
    totalAmount,
    dailyTip: dynamic
      ? '先复习艾宾浩斯曲线到期的内容,再完成今日新学'
      : `先完成今日新学,再复习前 ${rounds} 个学习日的内容`,
    memoryMode: dynamic ? 'ebbinghaus' : 'multi_round',
    reviewStrategy: params.reviewStrategy,
    memoryRounds: dynamic ? existing?.memoryRounds : rounds,
    memoryNotes: Object.keys(memoryNotes).length > 0 ? memoryNotes : undefined,
    timeImages: params.timeImages ?? existing?.timeImages,
    timeNote: params.timeNote,
    scopeImages: params.scopeImages ?? existing?.scopeImages,
    groups: schedule.groups,
    dayContents: params.dayContents ?? existing?.dayContents,
    dayTargets: schedule.dayTargets,
    progress: existing?.progress ?? {},
    protectCards: existing?.protectCards ?? MAX_PROTECT_CARDS,
    protectRewardStreak: existing?.protectRewardStreak ?? 0,
    protectedDays: existing?.protectedDays ?? [],
    createdAt: existing?.createdAt ?? Date.now(),
  };
}

export interface FinishEstimate {
  done: boolean;
  endDate: Date | null;
  /** 还需多少个学习日 */
  daysLeft: number;
}

interface EstimateParams {
  totalAmount: number;
  dailyNew: number;
  unitLabel: string;
  startDateKey: string;
  weekdays: number[];
  /** 已学数量;已有计划按剩余内容估算 */
  learnedUnits?: number;
  today?: Date;
}

/** 按每日新学量估算学完日期(从今天或计划开始日往后数学习日) */
export function estimateFinish(params: EstimateParams): FinishEstimate {
  const perGroup = perGroupUnits(params.unitLabel);
  const remaining = Math.max(0, params.totalAmount - (params.learnedUnits ?? 0));
  if (remaining <= 0) return { done: true, endDate: null, daysLeft: 0 };

  const perDay = Math.max(1, Math.ceil(params.dailyNew / perGroup));
  const remainingGroups = Math.ceil(remaining / perGroup);
  const daysLeft = Math.ceil(remainingGroups / perDay);
  const weekdays = params.weekdays.length > 0 ? params.weekdays : ALL_WEEKDAYS;
  const today = params.today ?? new Date();
  const start = parseDateKey(params.startDateKey);
  const base =
    start && start.getTime() > today.getTime()
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate())
      : new Date(today.getFullYear(), today.getMonth(), today.getDate());

  let counted = 0;
  for (let i = 0; i < 3650; i += 1) {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    if (!weekdays.includes(date.getDay())) continue;
    counted += 1;
    if (counted >= daysLeft) return { done: false, endDate: date, daysLeft };
  }
  return { done: false, endDate: null, daysLeft };
}
