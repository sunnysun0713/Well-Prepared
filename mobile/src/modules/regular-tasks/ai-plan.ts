import { chatCompletion, type ChatContentPart } from '@/ai/openai-compat';
import { getProviderConfig } from '@/ai/providers';
import { parseDateKey } from '@/data/tasks';
import { MAX_PROTECT_CARDS, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';
import type { MemoryMode, RegularGroup, RegularPlan } from './types';

export const MEMORY_MODE_LABELS: Record<MemoryMode, string> = {
  multi_round: '多轮复习',
  ebbinghaus: '艾宾浩斯记忆曲线',
};

/** 创建计划时用户提供的信息 */
export interface PlanRequest {
  /** 学习范围 / 目标(文本或为空但提供了学习范围图片) */
  goal: string;
  /** 开始日期键 'YYYY-M-D' */
  startDateKey: string;
  /** 计划自然日跨度 */
  durationDays: number;
  /** 每周学习日 0=周日 … 6=周六 */
  weekdays: number[];
  /** 时间相关图片(课表/作息图 data URI 列表) */
  timeImages?: string[];
  /** 对时间安排的额外要求(怎么分配每天任务量) */
  timeNote?: string;
  /** 学习范围图片(教材目录/大纲/题库图 data URI 列表) */
  scopeImages?: string[];
  /** 记忆模式:多轮复习 / 艾宾浩斯记忆曲线 */
  memoryMode?: MemoryMode;
  /** 多轮复习的轮数;计划天数 ÷ 轮数 = 每轮天数 */
  memoryRounds?: number;
  /** 记忆模式下的额外规划备注 */
  memoryNotes?: Partial<Record<MemoryMode, string>>;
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
  const mode = request.memoryMode ?? 'multi_round';
  const modeLabel = MEMORY_MODE_LABELS[mode];
  const rounds =
    mode === 'multi_round' ? Math.max(1, Math.round(request.memoryRounds ?? 2)) : 0;
  const perRoundDays =
    rounds > 0 ? Math.max(1, Math.ceil(request.durationDays / rounds)) : 0;
  const modeStrategy =
    mode === 'ebbinghaus'
      ? '请按艾宾浩斯记忆曲线规律(第1/2/4/7/15天滚动复习)合理搭配每天的新学与复习组数'
      : `把学习内容分 ${rounds} 轮完整学完,每轮约 ${perRoundDays} 天(计划 ${request.durationDays} 天 ÷ ${rounds} 轮),按轮次分配每天的新学与复习任务组`;
  const extraNote = request.memoryNotes?.[mode]?.trim() ?? '';
  const timeNote = request.timeNote?.trim() ?? '';
  const timeImgCount = request.timeImages?.length ?? 0;
  const scopeImgCount = request.scopeImages?.length ?? 0;

  return `学习范围 / 目标:${request.goal || (scopeImgCount > 0 ? '请结合附带的学习范围图片提取核心学习目标与总量' : '通用学习计划')}
开始日期:${dateText(request.startDateKey)}
计划天数:${request.durationDays} 天
每周学习日:${weekdaysText(request.weekdays)}(硬性要求:只在学习日安排任务,休息日不安排)${timeNote ? `\n用户对时间安排的额外要求:${timeNote}` : ''}${timeImgCount > 0 ? `\n时间参考图片:已附带 ${timeImgCount} 张课表/时间安排图,请结合图中空闲时间评估每天负荷` : ''}${scopeImgCount > 0 ? `\n学习范围图片:已附带 ${scopeImgCount} 张教材/大纲/范围图,请结合图中章节或题量拆分任务` : ''}
记忆模式:${modeLabel}(${modeStrategy})${extraNote ? `\n用户额外规划要求:${extraNote}` : ''}

请输出一份 JSON 计划,格式:
{"title":"计划标题,不超过 12 个字","summary":"一句话说明计划","durationDays":${request.durationDays},"weekdays":[${request.weekdays.join(',')}],"unitLabel":"进度单位,如 词 / 页 / 课 / 题","groups":[{"label":"新学","dailyAmount":2,"unitsEach":100},{"label":"复习","dailyAmount":4,"unitsEach":50}],"dayAdjust":{"12-5":{"新学":1,"复习":2}},"dailyTip":"每天完成的要点与顺序,不超过 60 字"}

要求:
- durationDays、weekdays 与用户给出的时间情况一致;每周学习日是硬性要求,休息日不安排任务;
- groups 为 2–4 个每日任务组,label 用 2–4 个字(如 新学 / 复习 / 听课 / 练习);
- dailyAmount 是每天需要完成的组数;unitsEach 是每组对应的进度数量(用于计算总进度),根据学习范围、记忆模式与计划天数合理换算;
- 可以根据时间参考图片和学习范围灵活分配每天的任务量:某些天更忙或少安排、某些天多安排;需要调整的日期写进可选的 dayAdjust(键为组名,日期用「M-D」),最多列 15 天,未列出的日期按 dailyAmount 执行;
- 若为艾宾浩斯记忆曲线,复习节奏必须符合曲线(第1/2/4/7/15天),不能为了迁就每日任务量而打乱;
- 若用户填写了「用户额外规划要求」或「时间安排的额外要求」,优先遵循;
- unitLabel 与 unitsEach 的单位一致,如 词 / 页 / 课 / 题;
- dailyTip 要具体可执行,说明每天先做什么、后做什么;
- 只输出 JSON。`;
}

function buildUserMessageContent(request: PlanRequest): string | ChatContentPart[] {
  const prompt = buildUserPrompt(request);
  const timeImgs = request.timeImages ?? [];
  const scopeImgs = request.scopeImages ?? [];
  if (timeImgs.length === 0 && scopeImgs.length === 0) {
    return prompt;
  }
  const parts: ChatContentPart[] = [{ type: 'text', text: prompt }];
  for (const uri of timeImgs) {
    parts.push({ type: 'image_url', image_url: { url: uri } });
  }
  for (const uri of scopeImgs) {
    parts.push({ type: 'image_url', image_url: { url: uri } });
  }
  return parts;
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

/**
 * AI 可选的每日任务量调整(dayAdjust):
 * 只列出需要调整的日期,键为组名或组 id,日期支持「M-D」或「YYYY-M-D」。
 * 未列出的日期沿用 groups.dailyAmount。
 */
function parseDayTargets(
  value: unknown,
  groups: RegularGroup[],
  request: PlanRequest,
): Record<string, Record<string, number>> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const start = parseDateKey(request.startDateKey);
  const year = start ? start.getFullYear() : new Date().getFullYear();
  const byLabel = new Map<string, string>();
  for (const group of groups) byLabel.set(group.label, group.id);
  const result: Record<string, Record<string, number>> = {};
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (typeof rawVal !== 'object' || rawVal === null || Array.isArray(rawVal)) continue;
    let key = rawKey.trim();
    const short = /^(\d{1,2})[-/.](\d{1,2})$/.exec(key);
    if (short) {
      key = `${year}-${Number(short[1])}-${Number(short[2])}`;
    } else {
      // 统一成 dateKeyOf 的无补零格式,避免 "12-05" 与 "12-5" 对不上
      const full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key);
      if (!full) continue;
      const month = Number(full[2]);
      const day = Number(full[3]);
      if (month < 1 || month > 12 || day < 1 || day > 31) continue;
      key = `${Number(full[1])}-${month}-${day}`;
    }
    const targets: Record<string, number> = {};
    for (const [rawGroup, rawCount] of Object.entries(rawVal as Record<string, unknown>)) {
      const name = rawGroup.trim();
      const groupId = byLabel.get(name) ?? (groups.some((g) => g.id === name) ? name : null);
      if (!groupId || typeof rawCount !== 'number' || !Number.isFinite(rawCount)) continue;
      targets[groupId] = Math.max(1, Math.min(99, Math.round(rawCount)));
    }
    if (Object.keys(targets).length > 0) result[key] = targets;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** AI 返回内容 → 计划;用户填写的开始日期、天数、学习日在本地覆盖,保证与表单一致 */
function normalizePlan(raw: unknown, request: PlanRequest): RegularPlan {
  const data = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const titleText = typeof data.title === 'string' ? data.title.trim() : '';
  const fallbackTitle = request.goal.trim() || '学习计划';
  const title = (titleText || fallbackTitle).slice(0, 12);
  const groups = parseGroups(data.groups);
  return {
    id: newPlanId(),
    title,
    summary:
      typeof data.summary === 'string' && data.summary.trim()
        ? data.summary.trim().slice(0, 60)
        : `用 ${request.durationDays} 天完成「${fallbackTitle.slice(0, 16)}」`,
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
    memoryMode: request.memoryMode ?? 'multi_round',
    memoryRounds: request.memoryRounds,
    memoryNotes: request.memoryNotes,
    timeImages: request.timeImages,
    timeNote: request.timeNote,
    scopeImages: request.scopeImages,
    groups,
    dayTargets: parseDayTargets(data.dayAdjust, groups, request),
    progress: {},
    protectCards: MAX_PROTECT_CARDS,
    protectRewardStreak: 0,
    protectedDays: [],
    createdAt: Date.now(),
  };
}

/** 调用内置 AI(OpenAI 兼容文本/多模态接口)生成学习计划 */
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
      { role: 'user', content: buildUserMessageContent(request) },
    ],
    signal,
    0.4,
  );
  return normalizePlan(extractJson(text), request);
}

/** 离线示例计划:未配置 API Key 或接口不可用时,仍可完整体验打卡与进度 */
export function buildLocalPlan(request: PlanRequest): RegularPlan {
  const goal = request.goal.trim() || '学习计划';
  // 标题取目标的第一句,避免长句在卡片上被截断得太生硬
  const firstClause = goal.split(/[，,;；。]/)[0]?.trim() || goal;
  const mode = request.memoryMode ?? 'multi_round';
  // 每天可用时长不固定,按记忆模式给固定的复习组数
  const reviewAmount = mode === 'ebbinghaus' ? 3 : 2;
  return {
    id: newPlanId(),
    title: (firstClause || '学习计划').slice(0, 12),
    summary: `用 ${request.durationDays} 天完成「${goal.slice(0, 16)}」`,
    startDateKey: request.startDateKey,
    durationDays: request.durationDays,
    weekdays: request.weekdays,
    unitLabel: '组',
    dailyTip:
      mode === 'ebbinghaus'
        ? '按艾宾浩斯节奏先复习到期内容,再完成今日新学'
        : '先完成新学,再按轮次复习巩固,保持连续打卡',
    memoryMode: mode,
    memoryRounds: request.memoryRounds,
    memoryNotes: request.memoryNotes,
    timeImages: request.timeImages,
    timeNote: request.timeNote,
    scopeImages: request.scopeImages,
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
