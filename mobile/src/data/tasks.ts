/** 任务数据层:类型定义与示例数据。运行时的可编辑状态见 tasks-context.tsx。 */

/** 任务类型:short = 短时任务(当天完成);span = 跨多天任务 */
export type TaskKind = 'short' | 'span';

export interface Task {
  id: string;
  title: string;
  /** 起始时间,格式 'HH:mm' */
  startTime: string;
  /** 结束时间,格式 'HH:mm' */
  endTime: string;
  /** 切换为「全天」前最近一次设置的起始时间,取消全天时恢复 */
  savedStartTime?: string;
  /** 切换为「全天」前最近一次设置的结束时间,取消全天时恢复 */
  savedEndTime?: string;
  note?: string;
  /** 任务类型;缺省视为短时任务,兼容旧存档 */
  kind?: TaskKind;
  /** 跨多天任务开始日期键 'YYYY-M-D';与所在分组一致 */
  startDateKey?: string;
  /** 跨多天任务结束日期键 'YYYY-M-D';短时任务为空 */
  endDateKey?: string;
  /** 由长时任务自动生成的开始/结束短时任务,指向长时任务 id */
  parentId?: string;
  /** 自动生成任务的角色 */
  spanRole?: 'start' | 'end';
  /** 由长时任务生成的短时任务携带的起止范围文案,显示在任务名后 */
  spanRange?: string;
  /** 提前提醒的分钟数;未设置表示无提醒 */
  remindAdvanceMinutes?: number;
  /** 闹钟铃声 id(见 reminder-sounds.ts);未设置表示默认铃声 */
  remindSound?: string;
  /** 短信提醒的提前分钟数,独立于闹钟提醒;未设置表示未开启 */
  smsRemindAdvanceMinutes?: number;
  /** 短信提醒铃声 id;未设置表示默认铃声 */
  smsRemindSound?: string;
  /** 是否收藏(紧急任务);收藏后每日任务顶部显示数量 */
  favorite?: boolean;
}

/** 任务状态:按日期键分组 */
export type TasksState = Record<string, Task[]>;

/** 日期键 'YYYY-MM-DD' */
export function dateKeyOf(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** 解析日期键;格式非法时返回 null */
export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/** 日期键转 UTC 天序号,用于跨天比较(不受时区与补零影响) */
export function dayIndex(key: string): number | null {
  const date = parseDateKey(key);
  if (!date) return null;
  return Math.round(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
}

/**
 * 找出同一天内时间重复的任务 id。
 * 以起始时刻为准:两条及以上任务的起始时刻相同即视为时间重复;无具体时刻的任务不参与。
 */
export function duplicateTimeTaskIds(tasks: Task[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const task of tasks) {
    if (!task.startTime) continue;
    const ids = groups.get(task.startTime);
    if (ids) ids.push(task.id);
    else groups.set(task.startTime, [task.id]);
  }
  const duplicates = new Set<string>();
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) duplicates.add(id);
  }
  return duplicates;
}

/**
 * 判断两条任务是否为「相同任务」(重复录入):
 * - 派生任务(parentId 存在)不作为独立任务参与匹配;
 * - 短时任务:同一天内,任务名(忽略首尾空格)与起始时间相同即视为同一条任务;
 *   若新任务与旧任务都有结束时间且不同,则只有起止时间完全一致或其中一方未填结束时间时合并;
 * - 长时任务:任务名、开始日期、结束日期与起始时间相同即视为同一条长时任务。
 */
export function isSameTaskIdentity(
  existingDateKey: string,
  existing: Task,
  incomingDateKey: string,
  incoming: Task,
): boolean {
  if (existing.parentId || incoming.parentId) return false;
  const existingIsSpan = isSpanTask(existing);
  const incomingIsSpan = isSpanTask(incoming);
  if (existingIsSpan !== incomingIsSpan) return false;
  if (existing.title.trim() !== incoming.title.trim()) return false;

  if (existingIsSpan) {
    return (
      existing.startDateKey === incoming.startDateKey &&
      existing.endDateKey === incoming.endDateKey &&
      existing.startTime === incoming.startTime
    );
  }

  if (existingDateKey !== incomingDateKey) return false;
  if (existing.startTime !== incoming.startTime) return false;
  // 若两边都有结束时间且不同,但任务名与起始时间完全一样,也属于同一任务的更新时间;
  // 以最新录入为准直接替换旧任务。
  return true;
}

/** 是否跨多天任务 */
export function isSpanTask(task: Task): boolean {
  return task.kind === 'span' && Boolean(task.startDateKey && task.endDateKey);
}

/** 跨多天任务是否覆盖某一天(含首尾) */
export function spanCoversDate(task: Task, date: Date): boolean {
  if (!isSpanTask(task)) return false;
  const start = dayIndex(task.startDateKey as string);
  const end = dayIndex(task.endDateKey as string);
  const target = dayIndex(dateKeyOf(date));
  if (start == null || end == null || target == null) return false;
  return target >= start && target <= end;
}

export type SpanStatus = 'pending' | 'active' | 'overdue';

export interface SpanProgress {
  status: SpanStatus;
  /** 总时长(毫秒) */
  totalMs: number;
  /** 已过时长(毫秒),未开始时为 0 */
  elapsedMs: number;
  /** 剩余时长(毫秒),已结束时为 0 */
  remainingMs: number;
  /** 剩余比例 0–1,用于倒计时进度条宽度:未开始时为 1,已结束时为 0 */
  remainingRatio: number;
  startAt: Date;
  endAt: Date;
}

function timeParts(value: string, fallbackHour: number): [number, number] {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? [Number(match[1]), Number(match[2])] : [fallbackHour, 0];
}

/** 计算跨多天任务的起止时刻与剩余进度 */
export function spanProgress(task: Task, now: Date = new Date()): SpanProgress | null {
  if (!isSpanTask(task)) return null;
  const startDate = parseDateKey(task.startDateKey as string);
  const endDate = parseDateKey(task.endDateKey as string);
  if (!startDate || !endDate) return null;
  const [sh, sm] = timeParts(task.startTime, 0);
  const [eh, em] = timeParts(task.endTime, 23);
  const startAt = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
    sh,
    sm,
  );
  const endAt = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate(),
    eh,
    em,
  );
  const totalMs = Math.max(60000, endAt.getTime() - startAt.getTime());
  const nowMs = now.getTime();
  const status: SpanStatus =
    nowMs >= endAt.getTime() ? 'overdue' : nowMs < startAt.getTime() ? 'pending' : 'active';
  const elapsedMs = Math.min(Math.max(nowMs - startAt.getTime(), 0), totalMs);
  return {
    status,
    totalMs,
    elapsedMs,
    remainingMs: Math.max(endAt.getTime() - nowMs, 0),
    remainingRatio: Math.max(0, Math.min(1, (endAt.getTime() - nowMs) / totalMs)),
    startAt,
    endAt,
  };
}

/** 剩余时长文案:天数优先,其次小时,最后分钟 */
export function formatRemaining(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return mins > 0 ? `${hours} 小时 ${mins} 分` : `${hours} 小时`;
  return `${mins} 分钟`;
}

/** 跨多天任务的日期范围文案;没有指定时刻时只显示日期 */
export function spanRangeLabel(task: Task): string {
  const start = task.startDateKey ? parseDateKey(task.startDateKey) : null;
  const end = task.endDateKey ? parseDateKey(task.endDateKey) : null;
  if (!start || !end) return '';
  const startText = `${start.getMonth() + 1}月${start.getDate()}日`;
  const endText = `${end.getMonth() + 1}月${end.getDate()}日`;
  const startTimeText = task.startTime ? ` ${task.startTime}` : '';
  const endTimeText = task.endTime ? ` ${task.endTime}` : '';
  return `${startText}${startTimeText} → ${endText}${endTimeText}`;
}

/** 跨多天任务的纯日期范围文案(不含时刻),用于任务卡片标题行 */
export function spanDateRangeLabel(task: Task): string {
  const start = task.startDateKey ? parseDateKey(task.startDateKey) : null;
  const end = task.endDateKey ? parseDateKey(task.endDateKey) : null;
  if (!start || !end) return '';
  const currentYear = new Date().getFullYear();
  const format = (date: Date) =>
    date.getFullYear() === currentYear
      ? `${date.getMonth() + 1}月${date.getDate()}日`
      : `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  return `${format(start)} → ${format(end)}`;
}

/** 'HH:mm' 平移分钟数,结果限制在当天 00:00–23:59 */
function shiftTime(value: string, deltaMinutes: number): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return value;
  const total = Math.min(
    Math.max(Number(match[1]) * 60 + Number(match[2]) + deltaMinutes, 0),
    23 * 60 + 59,
  );
  const hour = String(Math.floor(total / 60)).padStart(2, '0');
  const minute = String(total % 60).padStart(2, '0');
  return `${hour}:${minute}`;
}

const MARKER_MINUTES = 30;

/**
 * 长时任务派生出的两条短时任务:
 * 开始当天一条「开始 · 标题」,结束当天一条「结束 · 标题」。
 */
export function buildSpanMarkers(span: Task): { dateKey: string; task: Task }[] {
  if (!isSpanTask(span)) return [];
  const startKey = span.startDateKey as string;
  const endKey = span.endDateKey as string;
  const range = spanRangeLabel(span);

  // 开始标记:开始时刻起 30 分钟;越界时改为开始前 30 分钟
  let startFrom = span.startTime;
  let startTo = shiftTime(startFrom, MARKER_MINUTES);
  if (startTo <= startFrom) {
    startTo = startFrom;
    startFrom = shiftTime(startTo, -MARKER_MINUTES);
  }
  // 结束标记:结束时刻前 30 分钟;越界时改为结束后 30 分钟
  let endFrom = shiftTime(span.endTime, -MARKER_MINUTES);
  let endTo = span.endTime;
  if (endFrom >= endTo) {
    endFrom = endTo;
    endTo = shiftTime(endFrom, MARKER_MINUTES);
  }

  return [
    {
      dateKey: startKey,
      task: {
        id: `${span.id}-start`,
        title: `开始 · ${span.title}`,
        startTime: startFrom,
        endTime: startTo,
        note: span.note,
        spanRange: range,
        kind: 'short',
        parentId: span.id,
        spanRole: 'start',
        remindAdvanceMinutes: span.remindAdvanceMinutes,
        remindSound: span.remindSound,
        smsRemindAdvanceMinutes: span.smsRemindAdvanceMinutes,
        smsRemindSound: span.smsRemindSound,
      },
    },
    {
      dateKey: endKey,
      task: {
        id: `${span.id}-end`,
        title: `结束 · ${span.title}`,
        startTime: endFrom,
        endTime: endTo,
        note: span.note,
        spanRange: range,
        kind: 'short',
        parentId: span.id,
        spanRole: 'end',
        remindAdvanceMinutes: span.remindAdvanceMinutes,
        remindSound: span.remindSound,
        smsRemindAdvanceMinutes: span.smsRemindAdvanceMinutes,
        smsRemindSound: span.smsRemindSound,
      },
    },
  ];
}

/** 旧存档中长时任务派生任务的备注格式:「长时任务开始(范围)」 */
const LEGACY_MARKER_NOTE = /^长时任务(?:开始|结束)\((.+)\)$/;

/** 某天长时任务的开始 / 结束边界(对应派生标记 id) */
export interface SpanBoundary {
  spanId: string;
  role: 'start' | 'end';
  /** 与 buildSpanMarkers 生成的派生任务 id 一致 */
  markerId: string;
}

/**
 * 某天有哪些长时任务的开始 / 结束边界:
 * 用于日历蓝点(当天只有长时任务起止、没有当日任务时也显示)与长时任务一侧的红点提醒。
 */
export function spanBoundariesOn(dateKey: string, spans: Task[]): SpanBoundary[] {
  const result: SpanBoundary[] = [];
  for (const span of spans) {
    if (!isSpanTask(span)) continue;
    if (span.startDateKey === dateKey) {
      result.push({ spanId: span.id, role: 'start', markerId: `${span.id}-start` });
    }
    if (span.endDateKey === dateKey) {
      result.push({ spanId: span.id, role: 'end', markerId: `${span.id}-end` });
    }
  }
  return result;
}

/** 长时任务进度刚好过半的时刻落在哪一天;范围非法时返回 null */
export function spanHalfwayDateKey(span: Task): string | null {
  if (!isSpanTask(span)) return null;
  const startDate = parseDateKey(span.startDateKey as string);
  const endDate = parseDateKey(span.endDateKey as string);
  if (!startDate || !endDate) return null;
  const [sh, sm] = timeParts(span.startTime, 0);
  const [eh, em] = timeParts(span.endTime, 23);
  const startAt = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
    sh,
    sm,
  );
  const endAt = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate(),
    eh,
    em,
  );
  if (endAt.getTime() <= startAt.getTime()) return null;
  return dateKeyOf(new Date(startAt.getTime() + (endAt.getTime() - startAt.getTime()) / 2));
}

/**
 * 某天进度刚好过半的长时任务标记 id:
 * 与起止标记共用「长时任务」一侧红点的已读记录,点进长时任务后一起记为已读。
 */
export function spanHalfwayMarkerIdsOn(dateKey: string, spans: Task[]): string[] {
  const result: string[] = [];
  for (const span of spans) {
    if (spanHalfwayDateKey(span) === dateKey) result.push(`${span.id}-half`);
  }
  return result;
}

/**
 * 把旧存档里写在备注中的长时任务范围迁移到 spanRange 字段。
 * 新版本卡片将它显示在任务名后,备注位置留给用户自己填写的内容。
 */
export function migrateSpanMarkers(state: TasksState): TasksState {
  let changed = false;
  const next: TasksState = {};
  for (const [key, tasks] of Object.entries(state)) {
    next[key] = tasks.map((task) => {
      if (!task.spanRole || task.spanRange || !task.note) return task;
      const match = LEGACY_MARKER_NOTE.exec(task.note);
      if (!match) return task;
      changed = true;
      const migrated = { ...task, spanRange: match[1] };
      delete migrated.note;
      return migrated;
    });
  }
  return changed ? next : state;
}

/** 示例计划:相对今天的天数偏移 → 当日任务(时间为示意) */
const SAMPLE_PLAN: { offset: number; tasks: Omit<Task, 'id'>[] }[] = [
  {
    offset: -3,
    tasks: [
      { title: '整理上周资料', startTime: '10:00', endTime: '10:40', note: '归档到网盘' },
      { title: '健身 1 小时', startTime: '19:00', endTime: '20:00' },
    ],
  },
  {
    offset: -2,
    tasks: [
      { title: '项目评审会', startTime: '14:00', endTime: '15:30', note: '会议室 A' },
    ],
  },
  {
    offset: -1,
    tasks: [
      { title: '超市采购', startTime: '18:30', endTime: '19:15', note: '牛奶、鸡蛋' },
      { title: '视频剪辑', startTime: '20:00', endTime: '21:00' },
    ],
  },
  {
    offset: 0,
    tasks: [
      { title: '晨跑 3 公里', startTime: '07:30', endTime: '08:10', note: '沿江绿道' },
      { title: '吃早餐', startTime: '08:00', endTime: '08:20' },
      { title: '团队站会', startTime: '09:30', endTime: '10:00', note: '汇报本周进度' },
      { title: '午饭', startTime: '12:00', endTime: '12:40' },
      { title: '写周报', startTime: '15:00', endTime: '15:30', note: '整理本周任务完成情况' },
      { title: '阅读 30 分钟', startTime: '19:30', endTime: '20:00', note: '《设计模式》' },
      { title: '睡前复盘', startTime: '22:30', endTime: '22:45' },
    ],
  },
  {
    offset: 1,
    tasks: [
      { title: '牙医复诊', startTime: '10:30', endTime: '11:00', note: '市口腔医院' },
      { title: '朋友聚餐', startTime: '18:00', endTime: '20:30', note: '海底捞' },
    ],
  },
  {
    offset: 2,
    tasks: [{ title: '月度总结', startTime: '16:00', endTime: '17:00', note: '提交给主管' }],
  },
  {
    offset: 3,
    tasks: [],
  },
  {
    offset: 4,
    tasks: [
      { title: '家庭大扫除', startTime: '09:00', endTime: '11:00' },
      { title: '给车做保养', startTime: '14:30', endTime: '16:00', note: '4S 店' },
      { title: '夜跑 5 公里', startTime: '20:00', endTime: '20:50' },
    ],
  },
];

/** 用示例计划构建初始任务状态(按日期键分组) */
export function buildInitialTasks(): TasksState {
  const today = new Date();
  const state: TasksState = {};
  for (const plan of SAMPLE_PLAN) {
    const d = new Date(today);
    d.setDate(d.getDate() + plan.offset);
    const key = dateKeyOf(d);
    state[key] = plan.tasks.map((t, i) => ({ ...t, id: `${key}-${i}` }));
  }
  return state;
}
