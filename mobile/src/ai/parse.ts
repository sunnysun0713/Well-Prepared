import { dateKeyOf, dayIndex, parseDateKey } from '@/data/tasks';
import type { ExtractedTask, RawTaskItem } from './types';

/** AI 输出归一化:纯函数,把模型返回的相对表达(明天、下午3点)转成应用内部格式。 */

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const pad = (n: number) => String(n).padStart(2, '0');

function asString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function shiftDate(today: Date, days: number): string {
  const d = new Date(today);
  d.setDate(d.getDate() + days);
  return dateKeyOf(d);
}

/** 日期键平移天数;解析失败时原样返回 */
export function shiftDateKey(key: string, days: number): string {
  const date = parseDateKey(key);
  if (!date) return key;
  date.setDate(date.getDate() + days);
  return dateKeyOf(date);
}

/** 星期文字 → 数字(周一=1 … 周日=0) */
const WEEKDAY_NUM: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 0,
  天: 0,
};

/**
 * 归一化日期:支持 今天/明天/后天/昨天、星期X(取下一次出现)、YYYY-MM-DD、M月D日 等;
 * 无法识别时返回 null。
 */
export function tryNormalizeDate(value: unknown, today: Date): string | null {
  const s = asString(value).replace(/\s+/g, '');
  if (!s) return null;
  if (s.includes('今天') || s === '今日') return dateKeyOf(today);
  if (s.includes('明天') || s === '明日') return shiftDate(today, 1);
  if (s.includes('后天') || s === '后日') return shiftDate(today, 2);
  if (s.includes('昨天') || s === '昨日') return shiftDate(today, -1);

  // 星期X:取该星期的下一次出现(今天就是该星期时取今天)
  const wd = s.match(/^(?:周|星期|礼拜)([一二三四五六日天])$/);
  if (wd) {
    const target = WEEKDAY_NUM[wd[1]];
    const diff = (target - today.getDay() + 7) % 7;
    return shiftDate(today, diff);
  }

  // 完整日期:YYYY-MM-DD / YYYY/M/D / YYYY年M月D日
  const full = s.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/);
  if (full) {
    const d = new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]));
    if (d.getMonth() === Number(full[2]) - 1 && d.getDate() === Number(full[3])) {
      return dateKeyOf(d);
    }
    return null;
  }

  // 缺年份:M月D日,按今年处理;若已过则顺延到明年(与「星期X」取下一次出现保持一致)
  const md = s.match(/^(\d{1,2})月(\d{1,2})日?$/);
  if (md) {
    const d = new Date(today.getFullYear(), Number(md[1]) - 1, Number(md[2]));
    if (d.getMonth() === Number(md[1]) - 1 && d.getDate() === Number(md[2])) {
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (d.getTime() < todayStart.getTime()) {
        d.setFullYear(d.getFullYear() + 1);
      }
      return dateKeyOf(d);
    }
    return null;
  }

  return null;
}

/** 归一化日期;无法识别时兜底为今天 */
export function normalizeDate(value: unknown, today: Date): string {
  return tryNormalizeDate(value, today) ?? dateKeyOf(today);
}

/** 上午/下午修饰与小时数 → 24 小时制小时 */
function applyHalfDay(h: number, part: string): number {
  if (part === '下午' || part === '晚上') {
    return h < 12 ? h + 12 : h;
  }
  if (part === '中午') {
    return h < 11 ? h + 12 : h;
  }
  if (part === '上午' || part === '早上') {
    return h === 12 ? 0 : h;
  }
  return h;
}

/** 归一化时间;无法识别时返回空串(表示未指定时间)。允许 24:00 表示当天结束 */
export function normalizeTimeLoose(value: unknown): string {
  const s = asString(value).replace(/\s+/g, '');
  if (s === '24:00') return s;
  return normalizeTime(s);
}

/** 'HH:mm' → 当天分钟数;24:00 记为 1440 */
function toMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/** 当天分钟数 → 'HH:mm';1440 记为 24:00 */
function fromMinutes(total: number): string {
  const clamped = Math.min(Math.max(total, 0), 1440);
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

/**
 * 持续时长 → 分钟数:支持 90分钟 / 90 分钟 / 1.5小时 / 2小时30分 / 2 小时 / 45分 等;
 * 无法识别或超过 24 小时时返回 null。
 */
export function parseDurationMinutes(value: unknown): number | null {
  const s = asString(value).replace(/\s+/g, '');
  if (!s) return null;
  const match = s.match(/^(?:(\d+(?:\.\d+)?)小时)?(?:(\d+(?:\.\d+)?)分(?:钟)?)?$/);
  if (!match || (!match[1] && !match[2])) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  const total = Math.round(hours * 60 + minutes);
  if (total <= 0 || total > 1440) return null;
  return total;
}

/**
 * 起止时刻补齐:图中只给「起始+时长」或「结束+时长」时用 duration 推出另一端。
 * 返回补齐后的 [start, end];无法补齐时原样返回。
 */
function fillTimesWithDuration(start: string, end: string, duration: unknown): [string, string] {
  const minutes = parseDurationMinutes(duration);
  if (minutes === null) return [start, end];
  if (start && !end) return [start, fromMinutes(toMinutes(start) + minutes)];
  if (end && !start) return [fromMinutes(toMinutes(end) - minutes), end];
  return [start, end];
}

/**
 * 归一化时间:支持 HH:mm(可缺前导零)、中文表达(下午3点、上午9点半、晚上7点30分)等;
 * 无法识别时返回空串(表示未指定时间)。
 */
export function normalizeTime(value: unknown): string {
  const s = asString(value).replace(/\s+/g, '');
  if (!s) return '';
  if (TIME_RE.test(s)) return s;

  // H:mm 缺前导零
  const loose = s.match(/^(\d{1,2}):(\d{2})$/);
  if (loose && Number(loose[1]) <= 23 && Number(loose[2]) <= 59) {
    return `${pad(Number(loose[1]))}:${pad(Number(loose[2]))}`;
  }

  // 下午3点 / 上午9点半 / 晚上7点30分
  const cn = s.match(/^(上午|早上|中午|下午|晚上)?(\d{1,2})[点时](半|(\d{1,2})分)?$/);
  if (cn) {
    const h = applyHalfDay(Number(cn[2]), cn[1] ?? '');
    const m = cn[3] === '半' ? 30 : cn[3] ? Number(cn[4]) : 0;
    if (h <= 23 && m <= 59) return `${pad(h)}:${pad(m)}`;
  }

  return '';
}

/** 归一化单条原始条目:标题缺失时丢弃 */
export function normalizeTask(raw: RawTaskItem, today: Date): ExtractedTask | null {
  const title = asString(raw.title).slice(0, 50);
  if (!title) return null;
  const note = asString(raw.note).slice(0, 100);
  let dateKey = normalizeDate(raw.date, today);
  let endDateKey = tryNormalizeDate(raw.endDate, today);
  // 只给「起始+时长」或「结束+时长」时用 duration 补齐另一端;24:00 视为当天结束
  let [startTime, endTime] = fillTimesWithDuration(
    normalizeTimeLoose(raw.start),
    normalizeTimeLoose(raw.end),
    raw.duration,
  );
  // 跨零点:结束时刻早于起始时刻且未标结束日时,视为次日结束
  if (startTime && endTime && endTime < startTime && !endDateKey) {
    endDateKey = shiftDateKey(dateKey, 1);
  }
  // 只有结束日晚于开始日才算跨多天;模型读反时交换,同一天视为单日任务
  if (endDateKey) {
    const startIndex = dayIndex(dateKey);
    const endIndex = dayIndex(endDateKey);
    if (startIndex != null && endIndex != null && endIndex < startIndex) {
      [dateKey, endDateKey] = [endDateKey, dateKey];
    } else if (startIndex != null && endIndex === startIndex) {
      endDateKey = null;
    }
  }
  return {
    title,
    dateKey,
    endDateKey: endDateKey ?? undefined,
    startTime,
    endTime,
    note: note || undefined,
  };
}

/**
 * 解析模型返回文本中的 JSON:容忍 ```json 围栏与前后杂散文字。
 * 模型输出结构应为 { tasks: RawTaskItem[] }。
 */
export function parseModelResponse(text: string): RawTaskItem[] {
  const withoutFence = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '');
  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('AI 返回内容不是 JSON,请重试');
  }
  let data: unknown;
  try {
    data = JSON.parse(withoutFence.slice(start, end + 1));
  } catch {
    throw new Error('AI 返回的 JSON 解析失败,请重试');
  }
  const tasks = (data as { tasks?: unknown }).tasks;
  if (!Array.isArray(tasks)) {
    throw new Error('AI 返回内容缺少任务列表,请重试');
  }
  return tasks.filter((t): t is RawTaskItem => typeof t === 'object' && t !== null);
}

/** dateKey 转友好标签:今天 / 明天 / 昨天 / M月D日(跨年带年份) */
export function dateLabel(dateKey: string, today: Date): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const diff = Math.round(
    (Date.UTC(y, m - 1, d) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86400000,
  );
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === -1) return '昨天';
  if (y === today.getFullYear()) return `${m}月${d}日`;
  return `${y}年${m}月${d}日`;
}
