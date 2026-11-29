/** 规律任务的派生计算:学习日、进度、连续天数、最近打卡状态。 */
import { dateKeyOf, dayIndex, parseDateKey } from '@/data/tasks';
import type { RegularGroup, RegularPlan } from './types';

export const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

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

/** 计划总进度量(学习日 × 每天各组的单位数量) */
export function totalUnits(plan: RegularPlan): number {
  const perDay = plan.groups.reduce(
    (sum, group) => sum + group.dailyAmount * group.unitsEach,
    0,
  );
  return studyDayCount(plan) * perDay;
}

/** 当前组已完成数(限制在 0 – 每日目标) */
export function completedInGroup(
  plan: RegularPlan,
  dateKey: string,
  group: RegularGroup,
): number {
  const value = plan.progress[dateKey]?.[group.id] ?? 0;
  return Math.max(0, Math.min(value, group.dailyAmount));
}

/** 已完成的进度量 */
export function completedUnits(plan: RegularPlan): number {
  let units = 0;
  for (const [key, byGroup] of Object.entries(plan.progress)) {
    if (!isStudyDayKey(plan, key)) continue;
    for (const group of plan.groups) {
      const done = Math.max(
        0,
        Math.min(byGroup[group.id] ?? 0, group.dailyAmount),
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

/** 某天是否完成了全部要求 */
export function isDayCompleted(plan: RegularPlan, dateKey: string): boolean {
  if (!isStudyDayKey(plan, dateKey)) return false;
  const byGroup = plan.progress[dateKey];
  if (!byGroup) return false;
  return plan.groups.every(
    (group) => (byGroup[group.id] ?? 0) >= group.dailyAmount,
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
      else break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export type DayState = 'done' | 'partial' | 'missed' | 'rest' | 'outside';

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
    else state = 'missed';
    list.push({ key, date, state });
  }
  return list;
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
