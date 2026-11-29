import { chatCompletion } from '@/ai/openai-compat';
import { getProviderConfig } from '@/ai/providers';
import { parseDateKey } from '@/data/tasks';
import { MAX_PROTECT_CARDS, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';
import type { RegularGroup, RegularPlan } from './types';

/** 创建计划时用户提供的时间情况 */
export interface PlanRequest {
  /** 学习内容 / 目标 */
  goal: string;
  /** 开始日期键 'YYYY-M-D' */
  startDateKey: string;
  /** 计划自然日跨度 */
  durationDays: number;
  /** 每周学习日 0=周日 … 6=周六 */
  weekdays: number[];
  /** 每天可用时长(分钟);未填写为 null */
  dailyMinutes: number | null;
}

const SYSTEM_PROMPT =
  '你是一位学习计划规划师。请根据用户的学习目标与时间约束,制定一份可执行、有节奏的长期计划。只输出 JSON,不要输出 JSON 以外的任何内容。';

function weekdaysText(weekdays: number[]): string {
  const unique = [...new Set(weekdays)];
  if (unique.length === 0 || unique.length >= 7) return '每天';
  return WEEKDAY_ORDER.filter((d) => unique.includes(d))
    .map((d) => `周${WEEKDAY_LABELS[d]}`)
    .join('、');
}

function dateText(dateKey: string): string {
  const date = parseDateKey(dateKey) ?? new Date();
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function buildUserPrompt(request: PlanRequest): string {
  return `学习内容 / 目标:${request.goal}
开始日期:${dateText(request.startDateKey)}
计划天数:${request.durationDays} 天
每周学习日:${weekdaysText(request.weekdays)}
每天可用时长:${request.dailyMinutes != null ? `${request.dailyMinutes} 分钟` : '不限'}

请输出一份 JSON 计划,格式:
{"title":"计划标题,不超过 12 个字","summary":"一句话说明计划","durationDays":${request.durationDays},"weekdays":[${request.weekdays.join(',')}],"unitLabel":"进度单位,如 词 / 页 / 课 / 题","groups":[{"label":"新学","dailyAmount":2,"unitsEach":100},{"label":"复习","dailyAmount":4,"unitsEach":50}],"dailyTip":"每天完成的要点与顺序,不超过 60 字"}

要求:
- durationDays、weekdays 与用户给出的时间情况一致;
- groups 为 2–4 个每日任务组,label 用 2–4 个字(如 新学 / 复习 / 听课 / 练习);
- dailyAmount 是每天需要完成的组数;unitsEach 是每组对应的进度数量(用于计算总进度),根据学习目标与计划天数合理换算;
- unitLabel 与 unitsEach 的单位一致,如 词 / 页 / 课 / 题;
- dailyTip 要具体可执行,说明每天先做什么、后做什么;
- 只输出 JSON。`;
}

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('AI 返回的计划无法解析,请重试');
  }
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('AI 返回的计划无法解析,请重试');
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function parseGroups(value: unknown): RegularGroup[] {
  const groups: RegularGroup[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== 'object' || item === null) continue;
      const raw = item as Record<string, unknown>;
      const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 4) : '';
      if (!label) continue;
      groups.push({
        id: `group-${groups.length + 1}`,
        label,
        dailyAmount: clampInt(raw.dailyAmount, 1, 99, 1),
        unitsEach: clampInt(raw.unitsEach, 1, 1_000_000, 1),
      });
      if (groups.length >= 4) break;
    }
  }
  if (groups.length === 0) {
    groups.push({ id: 'group-1', label: '学习', dailyAmount: 1, unitsEach: 1 });
  }
  return groups;
}

function newPlanId(): string {
  return `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** AI 返回内容 → 计划;用户填写的开始日期、天数、学习日在本地覆盖,保证与表单一致 */
function normalizePlan(raw: unknown, request: PlanRequest): RegularPlan {
  const data = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const titleText = typeof data.title === 'string' ? data.title.trim() : '';
  const title = (titleText || request.goal.trim()).slice(0, 12);
  return {
    id: newPlanId(),
    title,
    summary:
      typeof data.summary === 'string' && data.summary.trim()
        ? data.summary.trim().slice(0, 60)
        : `用 ${request.durationDays} 天完成「${request.goal.trim().slice(0, 16)}」`,
    startDateKey: request.startDateKey,
    durationDays: request.durationDays,
    weekdays: request.weekdays,
    unitLabel:
      typeof data.unitLabel === 'string' && data.unitLabel.trim()
        ? data.unitLabel.trim().slice(0, 4)
        : '项',
    dailyTip:
      typeof data.dailyTip === 'string' && data.dailyTip.trim()
        ? data.dailyTip.trim().slice(0, 80)
        : '按顺序完成今天的要求,保持连续打卡',
    dailyMinutes: request.dailyMinutes,
    groups: parseGroups(data.groups),
    progress: {},
    protectCards: MAX_PROTECT_CARDS,
    protectRewardStreak: 0,
    protectedDays: [],
    createdAt: Date.now(),
  };
}

/** 调用内置 AI(OpenAI 兼容文本接口)生成学习计划 */
export async function generatePlanWithAi(
  request: PlanRequest,
  providerId: string,
  customModel: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<RegularPlan> {
  const config = getProviderConfig(providerId, customModel);
  const text = await chatCompletion(
    config,
    apiKey,
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(request) },
    ],
    signal,
    0.4,
  );
  return normalizePlan(extractJson(text), request);
}

/** 离线示例计划:未配置 API Key 或接口不可用时,仍可完整体验打卡与进度 */
export function buildLocalPlan(request: PlanRequest): RegularPlan {
  const goal = request.goal.trim();
  // 标题取目标的第一句,避免长句在卡片上被截断得太生硬
  const firstClause = goal.split(/[，,;；。]/)[0]?.trim() || goal;
  const reviewAmount = request.dailyMinutes
    ? Math.max(1, Math.round(request.dailyMinutes / 30))
    : 2;
  return {
    id: newPlanId(),
    title: (firstClause || '学习计划').slice(0, 12),
    summary: `用 ${request.durationDays} 天完成「${goal.slice(0, 16)}」`,
    startDateKey: request.startDateKey,
    durationDays: request.durationDays,
    weekdays: request.weekdays,
    unitLabel: '组',
    dailyTip: '先完成新学,再复习之前的内容,保持连续打卡',
    dailyMinutes: request.dailyMinutes,
    groups: [
      { id: 'group-1', label: '新学', dailyAmount: 1, unitsEach: 1 },
      { id: 'group-2', label: '复习', dailyAmount: reviewAmount, unitsEach: 1 },
    ],
    progress: {},
    protectCards: MAX_PROTECT_CARDS,
    protectRewardStreak: 0,
    protectedDays: [],
    createdAt: Date.now(),
  };
}
