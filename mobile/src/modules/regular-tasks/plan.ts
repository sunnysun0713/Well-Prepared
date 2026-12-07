/** 规律任务的派生计算:学习日、进度、连续天数、最近打卡状态。 */
import { dateKeyOf, dayIndex, parseDateKey } from '@/data/tasks';
import type { RegularGroup, RegularPlan } from './types';

export const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

/** 断电保护卡上限 */
export const MAX_PROTECT_CARDS = 2;
/** 每连续打卡多少天恢复一张保护卡 */
export const PROTECT_REWARD_DAYS = 7;

/** 星期选择顺序:周一 … 周日(数据里 0 表示周日) */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 每周学习日文案;全选显示「每天」 */
export function weekdayText(weekdays: number[]): string {
  const unique = [...new Set(weekdays)];
  if (unique.length === 0 || unique.length >= 7) return '每天';
  return WEEKDAY_ORDER.filter((d) => unique.includes(d))
    .map((d) => `周${WEEKDAY_LABELS[d]}`)
    .join('、');
}

/** 日期文案:M月D日;跨年显示完整年份 */
export function formatDate(date: Date): string {
  const currentYear = new Date().getFullYear();
  if (date.getFullYear() === currentYear) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

/** 计划结束日期键(含休息日) */
export function planEndDateKey(plan: RegularPlan): string {
  const start = parseDateKey(plan.startDateKey);
  if (!start) return plan.startDateKey;
  const end = new Date(start);
  end.setDate(start.getDate() + Math.max(plan.durationDays - 1, 0));
  return dateKeyOf(end);
}

/** 计划结束日期 */
export function planEndDate(plan: RegularPlan): Date | null {
  return parseDateKey(planEndDateKey(plan));
}

/** 某天是否计划内的学习日(开始日前、结束日后与休息日都返回 false) */
export function isStudyDay(plan: RegularPlan, date: Date): boolean {
  const startIdx = dayIndex(plan.startDateKey);
  const targetIdx = dayIndex(dateKeyOf(date));
  if (startIdx == null || targetIdx == null) return false;
  const offset = targetIdx - startIdx;
  if (offset < 0 || offset >= plan.durationDays) return false;
  if (plan.weekdays.length === 0) return true;
  return plan.weekdays.includes(date.getDay());
}

/** 日期键版本的学习日判断 */
export function isStudyDayKey(plan: RegularPlan, key: string): boolean {
  const date = parseDateKey(key);
  return date ? isStudyDay(plan, date) : false;
}

/** 某个日期是计划内的第几个学习日(1 起);非学习日或计划外返回 0 */
export function studyDayIndexOf(plan: RegularPlan, date: Date): number {
  if (!isStudyDay(plan, date)) return 0;
  const start = parseDateKey(plan.startDateKey);
  if (!start) return 0;
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let count = 0;
  for (let i = 0; cursor.getTime() <= target.getTime() && i < 3650; i += 1) {
    if (isStudyDay(plan, cursor)) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/** 计划内学习日总数 */
export function studyDayCount(plan: RegularPlan): number {
  const start = parseDateKey(plan.startDateKey);
  if (!start) return 0;
  let count = 0;
  for (let i = 0; i < plan.durationDays; i += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    if (isStudyDay(plan, date)) count += 1;
  }
  return count;
}

/** 计划总进度量(学习日 × 每天各组的单位数量;个别日期按 dayTargets 调整) */
export function totalUnits(plan: RegularPlan): number {
  const start = parseDateKey(plan.startDateKey);
  if (!start) return 0;
  let units = 0;
  for (let i = 0; i < plan.durationDays; i += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    if (!isStudyDay(plan, date)) continue;
    const key = dateKeyOf(date);
    for (const group of plan.groups) {
      units += groupTargetForDay(plan, key, group) * group.unitsEach;
    }
  }
  return units;
}

/**
 * 某天某组的当日目标组数:
 * 优先使用 AI 按时间图片给出的 dayTargets 调整,没有则用每组每日固定组数。
 */
export function groupTargetForDay(
  plan: RegularPlan,
  dateKey: string,
  group: RegularGroup,
): number {
  const override = plan.dayTargets?.[dateKey]?.[group.id];
  return typeof override === 'number' && Number.isFinite(override) && override >= 1
    ? Math.min(Math.round(override), 99)
    : group.dailyAmount;
}

/** 当前组已完成数(限制在 0 – 当日目标) */
export function completedInGroup(
  plan: RegularPlan,
  dateKey: string,
  group: RegularGroup,
): number {
  const value = plan.progress[dateKey]?.[group.id] ?? 0;
  return Math.max(0, Math.min(value, groupTargetForDay(plan, dateKey, group)));
}

/** 已完成的进度量 */
export function completedUnits(plan: RegularPlan): number {
  let units = 0;
  for (const [key, byGroup] of Object.entries(plan.progress)) {
    if (!isStudyDayKey(plan, key)) continue;
    for (const group of plan.groups) {
      const done = Math.max(
        0,
        Math.min(byGroup[group.id] ?? 0, groupTargetForDay(plan, key, group)),
      );
      units += done * group.unitsEach;
    }
  }
  return units;
}

/** 完成比例 0–1 */
export function progressRatio(plan: RegularPlan): number {
  const total = totalUnits(plan);
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, completedUnits(plan) / total));
}

/** 某天是否有任意进度(用于连续打卡统计) */
export function hasAnyProgress(plan: RegularPlan, dateKey: string): boolean {
  if (!isStudyDayKey(plan, dateKey)) return false;
  const byGroup = plan.progress[dateKey];
  if (!byGroup) return false;
  return plan.groups.some((group) => (byGroup[group.id] ?? 0) > 0);
}

/** 某天是否完成了全部要求(按当日目标组数判断) */
export function isDayCompleted(plan: RegularPlan, dateKey: string): boolean {
  if (!isStudyDayKey(plan, dateKey)) return false;
  const byGroup = plan.progress[dateKey];
  if (!byGroup) return false;
  return plan.groups.every(
    (group) => (byGroup[group.id] ?? 0) >= groupTargetForDay(plan, dateKey, group),
  );
}

/**
 * 连续学习天数。
 * 今天尚未打卡时从昨天开始统计,避免白天显示断签;休息日不计入也不打断。
 */
export function streakDays(plan: RegularPlan, today: Date = new Date()): number {
  const startIdx = dayIndex(plan.startDateKey);
  if (startIdx == null) return 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayKey = dateKeyOf(cursor);
  if (!isStudyDay(plan, cursor) || !hasAnyProgress(plan, todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let count = 0;
  for (let i = 0; i < plan.durationDays + 366; i += 1) {
    const key = dateKeyOf(cursor);
    const idx = dayIndex(key);
    if (idx == null || idx < startIdx) break;
    if (isStudyDay(plan, cursor)) {
      if (hasAnyProgress(plan, key)) count += 1;
      // 保护卡抵消的缺勤日:不打断连续,也不增加天数
      else if (!plan.protectedDays.includes(key)) break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export type DayState = 'done' | 'partial' | 'missed' | 'rest' | 'outside' | 'protected';

export interface DayStatus {
  key: string;
  date: Date;
  state: DayState;
}

/** 截至今天(含)最近 count 天的打卡状态,用于连续学习展示 */
export function recentDays(
  plan: RegularPlan,
  count: number,
  end: Date = new Date(),
): DayStatus[] {
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const startIdx = dayIndex(plan.startDateKey);
  const list: DayStatus[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const date = new Date(endDay);
    date.setDate(endDay.getDate() - i);
    const key = dateKeyOf(date);
    const idx = dayIndex(key);
    const inRange =
      startIdx != null && idx != null && idx >= startIdx && idx < startIdx + plan.durationDays;
    let state: DayState;
    if (!inRange) state = 'outside';
    else if (!isStudyDay(plan, date)) state = 'rest';
    else if (isDayCompleted(plan, key)) state = 'done';
    else if (hasAnyProgress(plan, key)) state = 'partial';
    else if (plan.protectedDays.includes(key)) state = 'protected';
    else state = 'missed';
    list.push({ key, date, state });
  }
  return list;
}

export interface ProtectInfo {
  cards: number;
  /** 距离下一张保护卡还需要连续学习的天数(已满时无意义) */
  remaining: number;
  full: boolean;
}

/** 断电保护卡当前状态与下一张的距离 */
export function protectInfo(plan: RegularPlan, today: Date = new Date()): ProtectInfo {
  const streak = streakDays(plan, today);
  const nextMilestone = (Math.floor(streak / PROTECT_REWARD_DAYS) + 1) * PROTECT_REWARD_DAYS;
  return {
    cards: plan.protectCards,
    remaining: Math.max(1, nextMilestone - streak),
    full: plan.protectCards >= MAX_PROTECT_CARDS,
  };
}

/**
 * 缺勤自动消耗保护卡:
 * 最近一次学习日之后若有连续缺勤的学习日,且保护卡足以覆盖整段缺勤,则消耗对应张数;
 * 覆盖不了就不消耗(反正连续天数已断,先把卡留着)。
 */
export function applyStreakProtection(
  plan: RegularPlan,
  today: Date = new Date(),
): RegularPlan {
  if (plan.protectCards <= 0) return plan;
  const todayIdx = dayIndex(dateKeyOf(today));
  const startIdx = dayIndex(plan.startDateKey);
  const startDate = parseDateKey(plan.startDateKey);
  if (todayIdx == null || startIdx == null || !startDate) return plan;

  // 最近一次有进度的学习日(今天之前)
  let lastProgressIdx: number | null = null;
  for (const key of Object.keys(plan.progress)) {
    if (!isStudyDayKey(plan, key) || !hasAnyProgress(plan, key)) continue;
    const idx = dayIndex(key);
    if (idx == null || idx >= todayIdx) continue;
    if (lastProgressIdx == null || idx > lastProgressIdx) lastProgressIdx = idx;
  }
  if (lastProgressIdx == null) return plan;

  // 收集最近学习日之后、今天之前的连续缺勤学习日
  const gap: string[] = [];
  for (let i = lastProgressIdx - startIdx + 1; i < plan.durationDays; i += 1) {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + i);
    const idx = dayIndex(dateKeyOf(date));
    if (idx == null || idx >= todayIdx) break;
    if (!isStudyDay(plan, date)) continue;
    const key = dateKeyOf(date);
    if (hasAnyProgress(plan, key)) break;
    if (plan.protectedDays.includes(key)) continue;
    gap.push(key);
  }

  if (gap.length === 0 || gap.length > plan.protectCards) return plan;
  return {
    ...plan,
    protectCards: plan.protectCards - gap.length,
    protectedDays: [...new Set([...plan.protectedDays, ...gap])],
  };
}

/** 连续打卡达到 7 的倍数时恢复保护卡,最多 2 张;到上限后里程碑照常推进 */
export function applyProtectRewards(
  plan: RegularPlan,
  today: Date = new Date(),
): RegularPlan {
  const streak = streakDays(plan, today);
  let rewardStreak = plan.protectRewardStreak;
  let cards = plan.protectCards;
  let changed = false;
  while (streak >= rewardStreak + PROTECT_REWARD_DAYS) {
    rewardStreak += PROTECT_REWARD_DAYS;
    if (cards < MAX_PROTECT_CARDS) cards += 1;
    changed = true;
  }
  if (!changed) return plan;
  return { ...plan, protectCards: cards, protectRewardStreak: rewardStreak };
}

/** 数据归一化:先按缺勤消耗保护卡,再按连续天数恢复保护卡 */
export function normalizeProtection(
  plan: RegularPlan,
  today: Date = new Date(),
): RegularPlan {
  return applyProtectRewards(applyStreakProtection(plan, today), today);
}

/** 从 from(含)起下一个学习日;计划已结束返回 null */
export function nextStudyDay(plan: RegularPlan, from: Date = new Date()): Date | null {
  const start = parseDateKey(plan.startDateKey);
  if (!start) return null;
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const startOfPlan = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const cursor = new Date(
    base.getTime() < startOfPlan.getTime() ? startOfPlan : base,
  );
  for (let i = 0; i < plan.durationDays; i += 1) {
    const date = new Date(cursor);
    date.setDate(cursor.getDate() + i);
    if (isStudyDay(plan, date)) return date;
  }
  return null;
}
