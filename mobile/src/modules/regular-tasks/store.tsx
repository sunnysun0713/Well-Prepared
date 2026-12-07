import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateKeyOf } from '@/data/tasks';
import { demoParam, demoToday } from './demo';
import { groupTargetForDay, MAX_PROTECT_CARDS, normalizeProtection } from './plan';
import type { MemoryMode, PlanDayContent, RegularGroup, RegularPlan } from './types';

/** 规律任务存档键:计划列表 + 当前选中的计划 */
const STORAGE_KEY = 'regular-plans-v1';

interface StoredState {
  plans: RegularPlan[];
  activePlanId: string;
}

const DEFAULT_STATE: StoredState = { plans: [], activePlanId: '' };

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function parseGroup(value: unknown): RegularGroup | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const id = asString(raw.id);
  const label = asString(raw.label).trim();
  if (!id || !label) return null;
  return {
    id,
    label: label.slice(0, 6),
    dailyAmount: asInt(raw.dailyAmount, 1, 99, 1),
    unitsEach: asInt(raw.unitsEach, 1, 1_000_000, 1),
  };
}

/** 个别日期的任务量调整:dateKey → groupId → 组数 */
function parseDayTargets(value: unknown): Record<string, Record<string, number>> | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const result: Record<string, Record<string, number>> = {};
  for (const [key, byGroup] of Object.entries(value)) {
    if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(key)) continue;
    if (typeof byGroup !== 'object' || byGroup === null) continue;
    const targets: Record<string, number> = {};
    for (const [groupId, count] of Object.entries(byGroup)) {
      if (typeof count === 'number' && Number.isFinite(count)) {
        targets[groupId] = Math.max(1, Math.min(99, Math.round(count)));
      }
    }
    if (Object.keys(targets).length > 0) result[key] = targets;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** 副标题文本数组:兼容单个字符串与数组,过滤空值 */
function parseContentTexts(value: unknown): string[] | undefined {
  const list = Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, 20))
        .filter(Boolean)
    : typeof value === 'string' && value.trim()
      ? [value.trim().slice(0, 20)]
      : [];
  return list.length > 0 ? list.slice(0, 12) : undefined;
}

/** 每日内容副标题:按学习日顺序,保留空位以对齐学习日索引 */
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
      newTexts: parseContentTexts(raw.newTexts ?? raw.newText ?? raw.new),
      reviewTexts: parseContentTexts(raw.reviewTexts ?? raw.reviewText ?? raw.review),
    });
  }
  return result.some((item) => item.newTexts || item.reviewTexts) ? result : undefined;
}

function parseProgress(value: unknown): Record<string, Record<string, number>> {
  if (typeof value !== 'object' || value === null) return {};
  const progress: Record<string, Record<string, number>> = {};
  for (const [key, byGroup] of Object.entries(value)) {
    if (typeof byGroup !== 'object' || byGroup === null) continue;
    const counts: Record<string, number> = {};
    for (const [groupId, count] of Object.entries(byGroup)) {
      if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
        counts[groupId] = Math.floor(count);
      }
    }
    if (Object.keys(counts).length > 0) progress[key] = counts;
  }
  return progress;
}

function parsePlan(value: unknown): RegularPlan | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const id = asString(raw.id);
  const title = asString(raw.title).trim();
  if (!id || !title) return null;
  const groups = Array.isArray(raw.groups)
    ? raw.groups.map(parseGroup).filter((g): g is RegularGroup => g !== null)
    : [];
  if (groups.length === 0) return null;
  return {
    id,
    title: title.slice(0, 24),
    summary: asString(raw.summary).slice(0, 120),
    startDateKey: asString(raw.startDateKey),
    durationDays: asInt(raw.durationDays, 1, 3650, 30),
    weekdays: Array.isArray(raw.weekdays)
      ? [...new Set(raw.weekdays.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6))]
      : [],
    unitLabel: asString(raw.unitLabel, '项').slice(0, 6) || '项',
    totalAmount:
      typeof raw.totalAmount === 'number' && Number.isInteger(raw.totalAmount) && raw.totalAmount >= 1
        ? Math.min(1_000_000, raw.totalAmount)
        : undefined,
    dailyTip: asString(raw.dailyTip).slice(0, 200),
    memoryMode:
      raw.memoryMode === 'ebbinghaus' || raw.memoryMode === 'multi_round'
        ? (raw.memoryMode as MemoryMode)
        : undefined,
    // 旧存档的「定量复习」('fixed') 归入多轮复习
    reviewStrategy:
      raw.reviewStrategy === 'dynamic'
        ? 'dynamic'
        : raw.reviewStrategy === 'multi_round' || raw.reviewStrategy === 'fixed'
          ? 'multi_round'
          : undefined,
    memoryRounds:
      typeof raw.memoryRounds === 'number' && Number.isInteger(raw.memoryRounds)
        ? Math.max(1, Math.min(20, raw.memoryRounds))
        : undefined,
    memoryNotes:
      typeof raw.memoryNotes === 'object' && raw.memoryNotes !== null
        ? {
            multi_round: asString((raw.memoryNotes as Record<string, unknown>).multi_round).slice(0, 300),
            ebbinghaus: asString((raw.memoryNotes as Record<string, unknown>).ebbinghaus).slice(0, 300),
          }
        : undefined,
    timeImages: Array.isArray(raw.timeImages)
      ? raw.timeImages.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : undefined,
    timeNote: asString(raw.timeNote).slice(0, 300) || undefined,
    scopeImages: Array.isArray(raw.scopeImages)
      ? raw.scopeImages.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : undefined,
    groups,
    dayContents: parseDayContents(raw.dayContents),
    dayTargets: parseDayTargets(raw.dayTargets),
    progress: parseProgress(raw.progress),
    protectCards: asInt(raw.protectCards, 0, MAX_PROTECT_CARDS, MAX_PROTECT_CARDS),
    protectRewardStreak: asInt(raw.protectRewardStreak, 0, 1_000_000, 0),
    protectedDays: Array.isArray(raw.protectedDays)
      ? raw.protectedDays.filter((key): key is string => typeof key === 'string')
      : [],
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : Date.now(),
  };
}

function parseStored(raw: string): StoredState | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const plans = Array.isArray(parsed.plans)
      ? parsed.plans.map(parsePlan).filter((p): p is RegularPlan => p !== null)
      : [];
    const activePlanId =
      typeof parsed.activePlanId === 'string' &&
      plans.some((plan) => plan.id === parsed.activePlanId)
        ? parsed.activePlanId
        : plans[0]?.id ?? '';
    return { plans, activePlanId };
  } catch {
    return null;
  }
}

/** 预览模式:Web 端 ?demo=streak10 / ?demo=dec10 / ?demo=plan 注入不同的示例计划 */
type DemoMode = 'streak10' | 'dec10' | 'plan';

function demoMode(): DemoMode | null {
  const value = demoParam();
  return value === 'streak10' || value === 'dec10' || value === 'plan' ? value : null;
}

/** 构造连续 10 天(含今天)有学习记录的示例计划,用于查看学习统计效果 */
function buildStreakDemoPlan(today: Date): RegularPlan {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 9);
  const progress: Record<string, Record<string, number>> = {};
  for (let i = 0; i < 10; i += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    // 今天只完成一部分:日历上今日为浅色打卡带 + 金色描边
    progress[dateKeyOf(day)] =
      i === 9 ? { 'group-1': 1, 'group-2': 1 } : { 'group-1': 1, 'group-2': 2 };
  }
  return {
    id: 'demo-streak-10',
    title: '六级冲刺(预览)',
    summary: '',
    startDateKey: dateKeyOf(start),
    durationDays: 30,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    unitLabel: '词',
    dailyTip: '',
    groups: [
      { id: 'group-1', label: '新学', dailyAmount: 1, unitsEach: 100 },
      { id: 'group-2', label: '复习', dailyAmount: 2, unitsEach: 50 },
    ],
    progress,
    // 演示:初始 0 张,连续 10 天会在归一化时补发 1 张(第 7 天里程碑)
    protectCards: 0,
    protectRewardStreak: 0,
    protectedDays: [],
    createdAt: Date.now(),
  };
}

/**
 * 十二月测试数据(配合 ?demo=dec10,今天固定为 12 月 10 日):
 * 12 月每天都打卡,唯独 12 月 4 日缺勤,由断电保护卡覆盖,日历上显示闪电标记。
 */
function buildDecemberDemoPlan(): RegularPlan {
  const groups: RegularGroup[] = [
    { id: 'group-1', label: '新学', dailyAmount: 1, unitsEach: 100 },
    { id: 'group-2', label: '复习', dailyAmount: 2, unitsEach: 50 },
  ];
  const progress: Record<string, Record<string, number>> = {};
  for (let day = 1; day <= 31; day += 1) {
    if (day === 4) continue;
    progress[dateKeyOf(new Date(2026, 11, day))] = { 'group-1': 1, 'group-2': 2 };
  }
  return {
    id: 'demo-dec-10',
    title: '十二月测试(预览)',
    summary: '',
    startDateKey: dateKeyOf(new Date(2026, 11, 1)),
    durationDays: 31,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    unitLabel: '词',
    dailyTip: '',
    groups,
    progress,
    // 已消耗 1 张保护卡覆盖 12 月 4 日,当前剩 1 张;连续 7 天奖励已领取过
    protectCards: 1,
    protectRewardStreak: 7,
    protectedDays: [dateKeyOf(new Date(2026, 11, 4))],
    createdAt: Date.now(),
  };
}

/**
 * AI 计划预览(配合 ?demo=plan):任务组上下两条,
 * 每行主标题下方带 AI 生成的内容副标题(如「学习第二章」「复习第一章」)。
 */
function buildAiPlanDemo(today: Date): RegularPlan {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const startKey = dateKeyOf(start);
  const todayKey = dateKeyOf(today);
  return {
    id: 'demo-ai-plan',
    title: '四级高频词',
    summary: '30词/天 · 动态复习 · 共 300词',
    startDateKey: startKey,
    durationDays: 30,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    unitLabel: '词',
    totalAmount: 300,
    dailyTip: '先复习艾宾浩斯曲线到期的内容,再完成今日新学',
    memoryMode: 'ebbinghaus',
    reviewStrategy: 'dynamic',
    groups: [
      { id: 'group-1', label: '新学', dailyAmount: 3, unitsEach: 10 },
      { id: 'group-2', label: '复习', dailyAmount: 2, unitsEach: 10 },
    ],
    // 副标题数量即组数:今天是第 2 个学习日,新学 3 组、复习 1 组
    dayContents: [
      {
        newTexts: ['学习第一章', '学习第二章', '学习第三章'],
        reviewTexts: ['复习第一章', '复习第二章'],
      },
      {
        newTexts: ['学习第四章', '学习第五章', '学习第六章'],
        reviewTexts: ['复习第一章'],
      },
      { newTexts: ['学习第七章', '学习第八章'], reviewTexts: ['复习第二章'] },
      { newTexts: ['学习第九章'], reviewTexts: ['复习第三章'] },
      { newTexts: ['学习第十章'], reviewTexts: ['复习第四章'] },
    ],
    dayTargets: {
      [startKey]: { 'group-1': 3, 'group-2': 2 },
      [todayKey]: { 'group-1': 3, 'group-2': 1 },
    },
    progress: {
      [startKey]: { 'group-1': 3, 'group-2': 2 },
      [todayKey]: { 'group-1': 1, 'group-2': 1 },
    },
    protectCards: 2,
    protectRewardStreak: 0,
    protectedDays: [],
    createdAt: Date.now(),
  };
}

type Action =
  | { type: 'REPLACE'; state: StoredState }
  | { type: 'ADD'; plan: RegularPlan }
  | { type: 'UPDATE'; plan: RegularPlan }
  | { type: 'DELETE'; id: string }
  | { type: 'ACTIVE'; id: string }
  | { type: 'RENAME'; id: string; title: string }
  | { type: 'RESET_PROGRESS'; id: string }
  | { type: 'INCREMENT'; planId: string; dateKey: string; groupId: string }
  | { type: 'COMPLETE_DAY'; planId: string; dateKey: string }
  | { type: 'NORMALIZE'; today: number };

function withActive(state: StoredState, plans: RegularPlan[]): StoredState {
  const activePlanId = plans.some((plan) => plan.id === state.activePlanId)
    ? state.activePlanId
    : plans[0]?.id ?? '';
  return { plans, activePlanId };
}

function reducer(state: StoredState, action: Action): StoredState {
  switch (action.type) {
    case 'REPLACE':
      return action.state;
    case 'ADD':
      return { plans: [...state.plans, action.plan], activePlanId: action.plan.id };
    case 'UPDATE':
      return {
        ...state,
        plans: state.plans.map((plan) =>
          plan.id === action.plan.id ? action.plan : plan,
        ),
      };
    case 'DELETE':
      return withActive(
        state,
        state.plans.filter((plan) => plan.id !== action.id),
      );
    case 'ACTIVE':
      return state.plans.some((plan) => plan.id === action.id)
        ? { ...state, activePlanId: action.id }
        : state;
    case 'RENAME':
      return {
        ...state,
        plans: state.plans.map((plan) =>
          plan.id === action.id ? { ...plan, title: action.title } : plan,
        ),
      };
    case 'RESET_PROGRESS':
      // 清空打卡记录重新开始;保护卡保留,连续天数奖励里程重置
      return {
        ...state,
        plans: state.plans.map((plan) =>
          plan.id === action.id
            ? { ...plan, progress: {}, protectedDays: [], protectRewardStreak: 0 }
            : plan,
        ),
      };
    case 'INCREMENT':
      return {
        ...state,
        plans: state.plans.map((plan) => {
          if (plan.id !== action.planId) return plan;
          const group = plan.groups.find((g) => g.id === action.groupId);
          if (!group) return plan;
          const day = plan.progress[action.dateKey] ?? {};
          const current = day[action.groupId] ?? 0;
          if (current >= groupTargetForDay(plan, action.dateKey, group)) return plan;
          return {
            ...plan,
            progress: {
              ...plan.progress,
              [action.dateKey]: { ...day, [action.groupId]: current + 1 },
            },
          };
        }),
      };
    case 'COMPLETE_DAY':
      return {
        ...state,
        plans: state.plans.map((plan) => {
          if (plan.id !== action.planId) return plan;
          const day = { ...(plan.progress[action.dateKey] ?? {}) };
          for (const group of plan.groups) {
            day[group.id] = groupTargetForDay(plan, action.dateKey, group);
          }
          return {
            ...plan,
            progress: { ...plan.progress, [action.dateKey]: day },
          };
        }),
      };
    case 'NORMALIZE': {
      // 缺勤消耗保护卡 / 连续 7 天恢复保护卡:无变化时返回原状态,避免无效渲染
      const now = new Date(action.today);
      let changed = false;
      const plans = state.plans.map((plan) => {
        const next = normalizeProtection(plan, now);
        if (next !== plan) changed = true;
        return next;
      });
      return changed ? { ...state, plans } : state;
    }
  }
}

interface RegularPlansValue {
  plans: RegularPlan[];
  activePlanId: string;
  setActivePlanId: (id: string) => void;
  addPlan: (plan: RegularPlan) => void;
  deletePlan: (id: string) => void;
  /** 重命名计划 */
  renamePlan: (id: string, title: string) => void;
  /** 重置计划进度(清空打卡记录,保护卡保留) */
  resetProgress: (id: string) => void;
  /** 完成某组的一次(组)任务 */
  incrementGroup: (planId: string, dateKey: string, groupId: string) => void;
  /** 一键打卡:完成当天全部要求 */
  completeDay: (planId: string, dateKey: string) => void;
  /** 重新设置计划:整体替换同 id 计划(打卡记录由调用方保留) */
  updatePlan: (plan: RegularPlan) => void;
}

const RegularPlansContext = createContext<RegularPlansValue | null>(null);

/** 规律任务数据提供者:AsyncStorage 持久化,挂在应用根部以保留跨模块状态 */
export function RegularPlansProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, DEFAULT_STATE);
  // 本地存档读取完成后才允许回写,避免用空数据覆盖存档
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let raw: string | null = null;
      try {
        raw = await AsyncStorage.getItem(STORAGE_KEY);
      } catch {
        raw = null;
      }
      if (cancelled) return;
      let initial: StoredState | null = raw ? parseStored(raw) : null;
      // 预览模式:替换掉旧演示计划,注入当前模式的示例并选中
      const mode = demoMode();
      if (mode) {
        const demo =
          mode === 'dec10'
            ? buildDecemberDemoPlan()
            : mode === 'plan'
              ? buildAiPlanDemo(new Date())
              : buildStreakDemoPlan(new Date());
        const base = initial ?? DEFAULT_STATE;
        initial = {
          plans: [demo, ...base.plans.filter((plan) => !plan.id.startsWith('demo-'))],
          activePlanId: demo.id,
        };
      }
      if (initial) dispatch({ type: 'REPLACE', state: initial });
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {
      // 保存失败不影响本次使用,下次变更时重试
    });
  }, [hydrated, state]);

  // 计划变化后归一化保护卡:补发 7 天奖励、对连续缺勤自动消耗
  useEffect(() => {
    if (!hydrated) return;
    dispatch({ type: 'NORMALIZE', today: (demoToday() ?? new Date()).getTime() });
  }, [hydrated, state.plans]);

  const setActivePlanId = useCallback((id: string) => {
    dispatch({ type: 'ACTIVE', id });
  }, []);

  const addPlan = useCallback((plan: RegularPlan) => {
    dispatch({ type: 'ADD', plan });
  }, []);

  const deletePlan = useCallback((id: string) => {
    dispatch({ type: 'DELETE', id });
  }, []);

  const renamePlan = useCallback((id: string, title: string) => {
    dispatch({ type: 'RENAME', id, title });
  }, []);

  const resetProgress = useCallback((id: string) => {
    dispatch({ type: 'RESET_PROGRESS', id });
  }, []);

  const incrementGroup = useCallback(
    (planId: string, dateKey: string, groupId: string) => {
      dispatch({ type: 'INCREMENT', planId, dateKey, groupId });
    },
    [],
  );

  const completeDay = useCallback((planId: string, dateKey: string) => {
    dispatch({ type: 'COMPLETE_DAY', planId, dateKey });
  }, []);

  const updatePlan = useCallback((plan: RegularPlan) => {
    dispatch({ type: 'UPDATE', plan });
  }, []);

  const value = useMemo(
    () => ({
      plans: state.plans,
      activePlanId: state.activePlanId,
      setActivePlanId,
      addPlan,
      deletePlan,
      renamePlan,
      resetProgress,
      incrementGroup,
      completeDay,
      updatePlan,
    }),
    [
      state.plans,
      state.activePlanId,
      setActivePlanId,
      addPlan,
      deletePlan,
      renamePlan,
      resetProgress,
      incrementGroup,
      completeDay,
      updatePlan,
    ],
  );

  return (
    <RegularPlansContext.Provider value={value}>{children}</RegularPlansContext.Provider>
  );
}

export function useRegularPlans(): RegularPlansValue {
  const ctx = useContext(RegularPlansContext);
  if (!ctx) {
    throw new Error('useRegularPlans 必须在 RegularPlansProvider 内使用');
  }
  return ctx;
}
