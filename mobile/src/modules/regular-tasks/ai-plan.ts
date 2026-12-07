import { chatCompletion, type ChatContentPart } from '@/ai/openai-compat';
import { getProviderConfig } from '@/ai/providers';
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import { MAX_PROTECT_CARDS, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';
import type {
  MemoryMode,
  PlanDayContent,
  RegularGroup,
  RegularPlan,
  ReviewStrategy,
} from './types';

export const MEMORY_MODE_LABELS: Record<MemoryMode, string> = {
  multi_round: '多轮复习',
  ebbinghaus: '艾宾浩斯记忆曲线',
};

/** 艾宾浩斯标准复习间隔(学习日偏移:第1/2/4/7/15个学习日复习之前的新学) */
export const EBBINGHAUS_INTERVALS = [1, 2, 4, 7, 15] as const;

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
  /** 修改已有计划时传入:让 AI 在原计划基础上调整,而不是重新创建 */
  currentPlan?: RegularPlan;
}

/** 预览日历中单日的任务安排 */
export interface PreviewDaySchedule {
  dateKey: string;
  date: Date;
  /** 计划内第几个自然日(1 起);不在计划内为 0 */
  planDayOffset: number;
  isStart: boolean;
  isEnd: boolean;
  isStudy: boolean;
  /** 第几个学习日(1 起);非学习日为 0 */
  studyIndex: number;
  /** 多轮复习下所属轮次(1 起) */
  roundIndex?: number;
  /** 当天是否为新一轮首日 */
  isRoundStart?: boolean;
  /** 新学组数 */
  newGroups: number;
  /** 复习组数 */
  reviewGroups: number;
  /** 总组数 */
  totalGroups: number;
  /** 当天安排简短文案,如「新1·复2」「第2轮·新1复2」「休」 */
  shortText: string;
  /** 当天安排详细说明(用于点击日期查看详情) */
  detailText: string;
}

/**
 * 根据用户已选策略 + 时间(含时间图片/额外要求) + 范围,
 * 计算计划内每一天的策略排期(用于最后确认页日历预览与本地示例计划生成)。
 * 严格遵循所选策略(多轮复习 / 艾宾浩斯记忆曲线),若上传了时间图片或填写了时间要求,
 * 会在保持策略结构的前提下按星期负荷微调每天的新学/复习组数。
 */
export function buildPreviewSchedule(request: PlanRequest): Map<string, PreviewDaySchedule> {
  const map = new Map<string, PreviewDaySchedule>();
  const start = parseDateKey(request.startDateKey);
  if (!start || request.durationDays < 1) return map;

  const mode = request.memoryMode ?? 'multi_round';
  const rounds =
    mode === 'multi_round' ? Math.max(1, Math.min(20, Math.round(request.memoryRounds ?? 2))) : 1;
  const activeWeekdays =
    request.weekdays.length > 0 ? request.weekdays : [0, 1, 2, 3, 4, 5, 6];
  const hasTimeImg = (request.timeImages?.length ?? 0) > 0;
  const noteText = `${request.timeNote ?? ''} ${request.memoryNotes?.[mode] ?? ''}`;

  // 解析用户在时间要求里提到的忙碌/轻松星期(或上传了课表图片时的默认工作日/周末负荷差)
  const weekdayWeight = (dow: number): 'light' | 'normal' | 'heavy' => {
    const dayChar = WEEKDAY_LABELS[dow];
    if (noteText.includes(`周${dayChar}`) || noteText.includes(`星期${dayChar}`)) {
      if (/忙|少|满课|没空|减/.test(noteText)) return 'light';
      if (/多|闲|空|加/.test(noteText)) return 'heavy';
    }
    if (/周末.*(多|加|充裕)/.test(noteText) && (dow === 0 || dow === 6)) return 'heavy';
    if (/工作日.*(忙|少)/.test(noteText) && dow >= 1 && dow <= 5) return 'light';
    if (hasTimeImg) {
      // 上传了课表/时间图时:周中课多适当减负,周末空闲适当加量,仍严格遵循所选策略
      if (dow === 3 || dow === 4) return 'light';
      if (dow === 0 || dow === 6) return 'heavy';
    }
    return 'normal';
  };

  // 先收集全部自然日与学习日列表
  const rawDays: { date: Date; key: string; offset: number; isStudy: boolean }[] = [];
  for (let i = 0; i < request.durationDays; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = dateKeyOf(d);
    const isStudy = activeWeekdays.includes(d.getDay());
    rawDays.push({ date: d, key, offset: i + 1, isStudy });
  }

  const totalStudyDays = rawDays.filter((d) => d.isStudy).length;
  const studyPerRound =
    mode === 'multi_round' && rounds > 0
      ? Math.max(1, Math.ceil(totalStudyDays / rounds))
      : totalStudyDays;

  // 记录每个学习日的新学组数,供艾宾浩斯按间隔回溯复习量
  const studyNewHistory: number[] = [];
  let studyCounter = 0;

  for (let i = 0; i < rawDays.length; i += 1) {
    const item = rawDays[i];
    const isStart = i === 0;
    const isEnd = i === rawDays.length - 1;

    if (!item.isStudy) {
      map.set(item.key, {
        dateKey: item.key,
        date: item.date,
        planDayOffset: item.offset,
        isStart,
        isEnd,
        isStudy: false,
        studyIndex: 0,
        newGroups: 0,
        reviewGroups: 0,
        totalGroups: 0,
        shortText: '休息',
        detailText: '休息日 · 不安排学习任务',
      });
      continue;
    }

    studyCounter += 1;
    const sIdx = studyCounter; // 1-based
    const weight = weekdayWeight(item.date.getDay());

    let newGroups = 1;
    let reviewGroups = 1;
    let roundIndex: number | undefined;
    let isRoundStart = false;
    let detailText = '';

    if (mode === 'ebbinghaus') {
      // 艾宾浩斯策略:前期推进新学,同时按 1/2/4/7/15 学习日间隔叠加到期复习;末段冲刺巩固
      const cutoff = Math.max(1, Math.floor(totalStudyDays * 0.8));
      if (sIdx <= cutoff) {
        newGroups = weight === 'heavy' ? 2 : 1;
      } else {
        newGroups = 0;
      }
      studyNewHistory.push(newGroups);

      let dueReview = 0;
      for (const gap of EBBINGHAUS_INTERVALS) {
        const prevIdx = sIdx - 1 - gap;
        if (prevIdx >= 0 && (studyNewHistory[prevIdx] ?? 0) > 0) {
          dueReview += 1;
        }
      }
      if (sIdx === 1 && dueReview === 0) {
        // 首日当晚即时初记回顾 1 组
        reviewGroups = 1;
      } else {
        reviewGroups = Math.max(1, Math.min(4, dueReview));
      }
      if (weight === 'light' && reviewGroups > 1 && newGroups > 0) {
        reviewGroups = Math.max(1, reviewGroups - 1);
      } else if (weight === 'heavy' && sIdx > cutoff) {
        reviewGroups = Math.min(4, reviewGroups + 1);
      }
      const dueHits = EBBINGHAUS_INTERVALS.filter((gap) => {
        const prevIdx = sIdx - 1 - gap;
        return prevIdx >= 0 && (studyNewHistory[prevIdx] ?? 0) > 0;
      });
      const hitNote =
        dueHits.length > 0
          ? `(含 ${dueHits.map((g) => `${g}天前`).join('/')}到期内容)`
          : '(当日初记巩固)';
      detailText =
        newGroups > 0
          ? `艾宾浩斯第 ${sIdx} 学习日:新学 ${newGroups} 组 + 复习 ${reviewGroups} 组${hitNote}`
          : `艾宾浩斯冲刺巩固:集中复习 ${reviewGroups} 组${hitNote}`;
    } else {
      // 多轮复习策略:按轮次推进
      roundIndex = Math.min(rounds, Math.floor((sIdx - 1) / studyPerRound) + 1);
      isRoundStart = (sIdx - 1) % studyPerRound === 0;
      if (roundIndex === 1) {
        // 第 1 轮:以新学推进为主 + 温故
        newGroups = weight === 'heavy' ? 2 : 1;
        reviewGroups = weight === 'light' ? 1 : 2;
        detailText = `第 1/${rounds} 轮 · 一轮精学:新学 ${newGroups} 组 + 复习 ${reviewGroups} 组`;
      } else {
        // 第 2 轮及以后:二轮/多轮全量复盘强化
        newGroups = 1;
        reviewGroups = weight === 'light' ? 1 : weight === 'heavy' ? 3 : 2;
        detailText = `第 ${roundIndex}/${rounds} 轮 · 第${roundIndex}轮统筹强化:新学 ${newGroups} 组 + 复习 ${reviewGroups} 组`;
      }
    }

    const totalGroups = newGroups + reviewGroups;
    const shortText =
      newGroups > 0 && reviewGroups > 0
        ? `新${newGroups}·复${reviewGroups}`
        : newGroups > 0
          ? `新学${newGroups}组`
          : `复习${reviewGroups}组`;

    map.set(item.key, {
      dateKey: item.key,
      date: item.date,
      planDayOffset: item.offset,
      isStart,
      isEnd,
      isStudy: true,
      studyIndex: sIdx,
      roundIndex,
      isRoundStart,
      newGroups,
      reviewGroups,
      totalGroups,
      shortText,
      detailText,
    });
  }

  return map;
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
  const currentPlan = request.currentPlan;
  const currentPlanText = currentPlan
    ? `当前计划(请在此基础上按用户要求修改;保留各任务组的 label、unitsEach、unitLabel 与总内容量,优先只调整每日组数与节奏):
${JSON.stringify({
  title: currentPlan.title,
  summary: currentPlan.summary,
  durationDays: currentPlan.durationDays,
  weekdays: currentPlan.weekdays,
  unitLabel: currentPlan.unitLabel,
  totalAmount: currentPlan.totalAmount,
  groups: currentPlan.groups.map((group) => ({
    label: group.label,
    dailyAmount: group.dailyAmount,
    unitsEach: group.unitsEach,
  })),
  memoryMode: currentPlan.memoryMode,
  memoryRounds: currentPlan.memoryRounds,
})}
`
    : '';

  return `学习范围 / 目标:${request.goal || (scopeImgCount > 0 ? '请结合附带的学习范围图片提取核心学习目标与总量' : '通用学习计划')}
开始日期:${dateText(request.startDateKey)}
计划天数:${request.durationDays} 天
每周学习日:${weekdaysText(request.weekdays)}(硬性要求:只在学习日安排任务,休息日不安排)${timeNote ? `\n用户对时间安排的额外要求:${timeNote}` : ''}${timeImgCount > 0 ? `\n时间参考图片:已附带 ${timeImgCount} 张课表/时间安排图,请结合图中空闲时间评估每天负荷` : ''}${scopeImgCount > 0 ? `\n学习范围图片:已附带 ${scopeImgCount} 张教材/大纲/范围图,请结合图中章节或题量拆分任务` : ''}
记忆模式:${modeLabel}(${modeStrategy})${extraNote ? `\n用户额外规划要求:${extraNote}` : ''}
${currentPlanText}
请输出一份 JSON 计划,格式:
{"title":"计划标题,不超过 12 个字","summary":"一句话说明计划","durationDays":${request.durationDays},"weekdays":[${request.weekdays.join(',')}],"unitLabel":"进度单位,如 词 / 页 / 课 / 题","groups":[{"label":"新学","dailyAmount":2,"unitsEach":100},{"label":"复习","dailyAmount":4,"unitsEach":50}],"dayAdjust":{"12-5":{"新学":1,"复习":2}},"dayContents":[{"new":["学习第二章","学习第三章"],"review":["复习第一章"]}],"dailyTip":"每天完成的要点与顺序,不超过 60 字"}

要求:
- durationDays、weekdays 与用户给出的时间情况一致;每周学习日是硬性要求,休息日不安排任务;
- groups 为 2–4 个每日任务组,label 用 2–4 个字(如 新学 / 复习 / 听课 / 练习);
- dailyAmount 是每天需要完成的组数;unitsEach 是每组对应的进度数量(用于计算总进度),根据学习范围、记忆模式与计划天数合理换算;
- 可以根据时间参考图片和学习范围灵活分配每天的任务量:某些天更忙或少安排、某些天多安排;需要调整的日期写进可选的 dayAdjust(键为组名,日期用「M-D」),最多列 15 天,未列出的日期按 dailyAmount 执行;
- 若为艾宾浩斯记忆曲线,复习节奏必须符合曲线(第1/2/4/7/15天),不能为了迁就每日任务量而打乱;
- 若用户填写了「用户额外规划要求」或「时间安排的额外要求」,优先遵循;
- 若提供了「当前计划」,以它为基准修改:保留学习范围、进度单位与任务组结构,优先调整每日任务量与节奏;
- 可选 dayContents:按学习日顺序给出每天的内容副标题;new / review 都是字符串数组,每个元素对应一组,数组长度 = 当天该组的组数,内容贴合学习范围,每条不超过 12 字;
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

/** 副标题数组:兼容单个字符串与数组,每个元素对应一组 */
function parseContentTexts(value: unknown): string[] | undefined {
  const list = Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, 16))
        .filter(Boolean)
    : typeof value === 'string' && value.trim()
      ? [value.trim().slice(0, 16)]
      : [];
  return list.length > 0 ? list.slice(0, 12) : undefined;
}

/** AI 返回的每日内容副标题:按学习日顺序,保留空位以对齐学习日索引 */
function parseDayContents(value: unknown): PlanDayContent[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result: PlanDayContent[] = [];
  for (const item of value.slice(0, 365)) {
    if (typeof item !== 'object' || item === null) {
      result.push({});
      continue;
    }
    const raw = item as Record<string, unknown>;
    result.push({
      newTexts: parseContentTexts(raw.new),
      reviewTexts: parseContentTexts(raw.review),
    });
  }
  return result.some((item) => item.newTexts || item.reviewTexts) ? result : undefined;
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

/**
 * 副标题数量即组数:按学习日把 dayContents 的长度写进当天的任务组目标。
 * 没有副标题的组保持原计划量。
 */
function applyDayContentTargets(
  targets: Record<string, Record<string, number>> | undefined,
  dayContents: PlanDayContent[] | undefined,
  groups: RegularGroup[],
  request: PlanRequest,
): Record<string, Record<string, number>> | undefined {
  if (!dayContents || dayContents.length === 0) return targets;
  const start = parseDateKey(request.startDateKey);
  if (!start) return targets;
  const activeWeekdays = request.weekdays.length > 0 ? request.weekdays : [0, 1, 2, 3, 4, 5, 6];
  const keys: string[] = [];
  for (let i = 0; i < request.durationDays && keys.length < dayContents.length; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (!activeWeekdays.includes(date.getDay())) continue;
    keys.push(dateKeyOf(date));
  }
  const newGroup = groups.find((group) => group.label.includes('新')) ?? groups[0];
  const reviewGroup =
    groups.find((group) => group.label.includes('复')) ?? groups[1] ?? groups[0];
  const next: Record<string, Record<string, number>> = { ...(targets ?? {}) };
  dayContents.forEach((content, index) => {
    const key = keys[index];
    if (!key) return;
    const byGroup = { ...(next[key] ?? {}) };
    if (content.newTexts?.length) {
      byGroup[newGroup.id] = Math.min(99, content.newTexts.length);
    }
    if (content.reviewTexts?.length) {
      byGroup[reviewGroup.id] = Math.min(99, content.reviewTexts.length);
    }
    if (Object.keys(byGroup).length > 0) next[key] = byGroup;
  });
  return Object.keys(next).length > 0 ? next : undefined;
}

/** AI 返回内容 → 计划;用户填写的开始日期、天数、学习日在本地覆盖,保证与表单一致 */
function normalizePlan(raw: unknown, request: PlanRequest): RegularPlan {
  const data = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const titleText = typeof data.title === 'string' ? data.title.trim() : '';
  const fallbackTitle = request.goal.trim() || '学习计划';
  const title = (titleText || fallbackTitle).slice(0, 12);
  const groups = parseGroups(data.groups);
  const dayContents = parseDayContents(data.dayContents);
  const dayTargets = applyDayContentTargets(
    parseDayTargets(data.dayAdjust, groups, request),
    dayContents,
    groups,
    request,
  );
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
    dayContents,
    dayTargets,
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

/**
 * 让 AI 在已有计划的基础上按用户要求修改。
 * 只替换任务组与每日节奏,保留打卡记录、总量、保护卡、图片与开始日期。
 */
export async function modifyPlanWithAi(
  plan: RegularPlan,
  requirement: string,
  providerId: string,
  customModel: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<RegularPlan> {
  const mode =
    plan.memoryMode ?? (plan.reviewStrategy === 'dynamic' ? 'ebbinghaus' : 'multi_round');
  const request: PlanRequest = {
    goal: plan.title,
    startDateKey: plan.startDateKey,
    durationDays: plan.durationDays,
    weekdays: plan.weekdays.length > 0 ? [...plan.weekdays] : [0, 1, 2, 3, 4, 5, 6],
    timeImages: plan.timeImages,
    timeNote: plan.timeNote,
    scopeImages: plan.scopeImages,
    memoryMode: mode,
    memoryRounds: plan.memoryRounds,
    memoryNotes: { ...(plan.memoryNotes ?? {}), [mode]: requirement.trim() },
    currentPlan: plan,
  };
  const generated = await generatePlanWithAi(
    request,
    providerId,
    customModel,
    apiKey,
    signal,
  );
  return {
    ...plan,
    summary: generated.summary,
    unitLabel: generated.unitLabel,
    dailyTip: generated.dailyTip,
    memoryMode: generated.memoryMode,
    memoryRounds: generated.memoryRounds,
    memoryNotes: generated.memoryNotes,
    timeNote: generated.timeNote,
    groups: generated.groups,
    dayContents: generated.dayContents ?? plan.dayContents,
    dayTargets: generated.dayTargets,
  };
}

/** 每日新学板块的照片识别结果:AI 只决定内容总量与每日新学量 */
export interface ScopeAnalysis {
  /** 概括照片内容的计划标题 */
  title: string;
  /** 照片内容总量(词数 / 页数 / 题数 …) */
  totalAmount: number;
  /** 进度单位,如 词 / 页 / 题 */
  unitLabel: string;
  /** 每日新学量 */
  dailyNew: number;
  /** 一句话说明 */
  summary: string;
  /** 按学习日顺序的每日内容副标题;长度约 totalAmount ÷ dailyNew */
  dayContents?: PlanDayContent[];
}

export interface ScopeAnalysisParams {
  /** 当前计划名称(默认名可被 AI 返回的更贴切标题替换) */
  title: string;
  /** 学习内容照片(data URI 列表) */
  images: string[];
  /** 时间相关照片(课表/作息图 data URI 列表) */
  timeImages?: string[];
  /** 对学习内容的一次性要求 */
  contentNote?: string;
  /** 对时间安排的一次性要求 */
  timeNote?: string;
  /** 每周学习日 0=周日 … 6=周六;空数组表示每天 */
  weekdays?: number[];
  /** 每日复习策略:AI 规划新学量时要与之匹配 */
  reviewStrategy: ReviewStrategy;
  /** 多轮复习的轮数:一轮即复习一遍(动态复习时忽略) */
  memoryRounds?: number;
  /** 当前单位,作为 AI 的参考 */
  unitLabel?: string;
}

/**
 * 识别学习内容照片,给出「总量 + 单位 + 每日新学量」。
 * 复习安排不交给 AI:计划仍然由 buildPlanSchedule 按用户选择的
 * 「每日复习」策略排期,保证新学与复习始终一致。
 */
export async function analyzeScopeWithAi(
  params: ScopeAnalysisParams,
  providerId: string,
  customModel: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<ScopeAnalysis> {
  const config = getProviderConfig(providerId, customModel);
  const rounds = Math.max(1, Math.min(20, Math.round(params.memoryRounds ?? 1)));
  const reviewText =
    params.reviewStrategy === 'dynamic'
      ? '动态复习:每天的复习量会按艾宾浩斯曲线(第 1/2/4/7/15 个学习日)由系统自动安排,请给出稳定、适中的每日新学量,避免积压过多到期复习。'
      : `多轮复习:一轮即复习一遍,每份内容学完后会在接下来的 ${rounds} 个学习日各复习一遍,每天复习量约为每日新学量的 ${rounds} 倍;请给出每天能承受的每日新学量。`;
  const unitHint = params.unitLabel
    ? `当前单位:${params.unitLabel};若照片内容明显更适合其它单位,可以改用更合适的单位。`
    : '';
  const timeImages = params.timeImages ?? [];
  const contentNote = params.contentNote?.trim() ?? '';
  const timeNote = params.timeNote?.trim() ?? '';
  const prompt = `计划名称:${params.title.trim() || '未命名'}
请阅读附带的学习内容照片(教材目录 / 单词表 / 题目页等),估算需要学习的总量,并决定每日新学量。
${unitHint}${contentNote ? `\n用户对学习内容的额外要求:${contentNote}` : ''}${timeImages.length > 0 ? `\n时间参考图片:已附带 ${timeImages.length} 张课表/作息图,请结合图中空闲时间评估每天可投入的学习量` : ''}${timeNote ? `\n用户对时间安排的额外要求:${timeNote}` : ''}
每周学习日:${weekdaysText(params.weekdays ?? [])}(只在这些学习日安排任务,非学习日休息;dailyNew 按学习日节奏估算)
要求:
- 多张照片可能是同一份内容的不同页,按顺序整体估算,不要重复计数;
- totalAmount:照片内容的合理总量(如词数 / 页数 / 题数),必须是大于 0 的整数;
- unitLabel:从 词 / 页 / 题 / 课 / 组 中选最合适的一个;
- dailyNew:每日新学量,必须 ≤ totalAmount;按常见学习强度给出可持续的量(如单词 20–80 个/天),同时考虑时间安排与一次性要求,让计划在约 15–60 个学习日内完成;
- title:概括照片内容的计划标题,不超过 12 个字;
- summary:一句话说明,不超过 30 个字;
- dayContents:可选,按学习日顺序的数组(长度约 totalAmount ÷ dailyNew 向上取整),每项 {"new":["学习第X章"],"review":["复习第Y章"]};new / review 都是字符串数组,每个元素对应一组,数组长度 = 当天该组组数;词按每组约 10 词、其它单位每组 1 个估算;新学内容按顺序覆盖学习范围,复习内容按上面的复习安排引用已学内容,每条不超过 12 字;
- 复习安排:${reviewText}
只输出 JSON,格式:{"title":"...","totalAmount":739,"unitLabel":"词","dailyNew":40,"summary":"...","dayContents":[{"new":["学习第一章","学习第二章"],"review":["复习第一章"]}]}`;

  const parts: ChatContentPart[] = [{ type: 'text', text: prompt }];
  for (const uri of params.images) {
    parts.push({ type: 'image_url', image_url: { url: uri } });
  }
  for (const uri of timeImages) {
    parts.push({ type: 'image_url', image_url: { url: uri } });
  }
  const text = await chatCompletion(
    config,
    apiKey,
    [
      {
        role: 'system',
        content:
          '你是一位学习计划规划师。请根据照片识别学习内容,给出总量与每日新学安排。只输出 JSON,不要输出 JSON 以外的任何内容。',
      },
      { role: 'user', content: parts },
    ],
    signal,
    0.3,
  );
  const raw = extractJson(text);
  const data = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const totalAmount = clampInt(data.totalAmount, 1, 100_000, 300);
  const dailyNew = Math.min(
    totalAmount,
    clampInt(data.dailyNew, 1, 100_000, Math.min(30, totalAmount)),
  );
  const unitLabel =
    typeof data.unitLabel === 'string' && data.unitLabel.trim()
      ? data.unitLabel.trim().slice(0, 4)
      : params.unitLabel?.trim().slice(0, 4) || '项';
  const fallbackTitle = params.title.trim() || '学习计划';
  const title =
    typeof data.title === 'string' && data.title.trim()
      ? data.title.trim().slice(0, 12)
      : fallbackTitle.slice(0, 12);
  const summary =
    typeof data.summary === 'string' && data.summary.trim()
      ? data.summary.trim().slice(0, 30)
      : `共 ${totalAmount}${unitLabel},每天新学 ${dailyNew}${unitLabel}`;
  return {
    title,
    totalAmount,
    unitLabel,
    dailyNew,
    summary,
    dayContents: parseDayContents(data.dayContents),
  };
}

/** 离线示例计划:未配置 API Key 或接口不可用时,仍可完整体验打卡与进度 */
export function buildLocalPlan(request: PlanRequest): RegularPlan {
  const goal = request.goal.trim() || '学习计划';
  // 标题取目标的第一句,避免长句在卡片上被截断得太生硬
  const firstClause = goal.split(/[，,;；。]/)[0]?.trim() || goal;
  const mode = request.memoryMode ?? 'multi_round';
  const defaultReview = mode === 'ebbinghaus' ? 2 : 2;
  const groups: RegularGroup[] = [
    { id: 'group-1', label: '新学', dailyAmount: 1, unitsEach: 1 },
    { id: 'group-2', label: '复习', dailyAmount: defaultReview, unitsEach: 1 },
  ];
  const schedule = buildPreviewSchedule(request);
  const dayTargets: Record<string, Record<string, number>> = {};
  for (const [key, item] of schedule.entries()) {
    if (!item.isStudy) continue;
    const newAmt = Math.max(1, item.newGroups || 1);
    const revAmt = Math.max(1, item.reviewGroups || 1);
    if (newAmt !== 1 || revAmt !== defaultReview) {
      dayTargets[key] = {
        'group-1': newAmt,
        'group-2': revAmt,
      };
    }
  }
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
    groups,
    dayTargets: Object.keys(dayTargets).length > 0 ? dayTargets : undefined,
    progress: {},
    protectCards: MAX_PROTECT_CARDS,
    protectRewardStreak: 0,
    protectedDays: [],
    createdAt: Date.now(),
  };
}
