/** 规律任务:长期计划的数据类型。 */

/** 记忆模式:多轮复习 / 艾宾浩斯记忆曲线(动态复习) */
export type MemoryMode = 'multi_round' | 'ebbinghaus';

/** 每日复习模式:动态复习(根据艾宾浩斯曲线自动安排) / 多轮复习(按轮数滚动复习) */
export type ReviewStrategy = 'dynamic' | 'multi_round';

/** 计划中的一类每日任务组,如「新学」「复习」 */
export interface RegularGroup {
  id: string;
  /** 任务组名称,2–4 字,如 新学 / 复习 / 听课 */
  label: string;
  /** 每天需要完成的组数 */
  dailyAmount: number;
  /** 每组对应的进度单位数量(如每组 10 词),用于换算总进度 */
  unitsEach: number;
}

/** 某个学习日的任务副标题(AI 按学习内容生成);每个元素对应一组 */
export interface PlanDayContent {
  /** 当日新学内容简述,如「学习第二章」;数量 = 当天新学组数 */
  newTexts?: string[];
  /** 当日复习内容简述,如「复习第一章」;数量 = 当天复习组数 */
  reviewTexts?: string[];
}

/** 一份长期规律计划 */
export interface RegularPlan {
  id: string;
  /** 计划标题,卡片顶部展示 */
  title: string;
  /** 一句话说明 */
  summary: string;
  /** 开始日期键 'YYYY-M-D' */
  startDateKey: string;
  /** 计划自然日跨度(含休息日) */
  durationDays: number;
  /** 每周学习日 0=周日 … 6=周六;空数组表示每天 */
  weekdays: number[];
  /** 进度单位,如 词 / 页 / 课 / 组 */
  unitLabel: string;
  /** 计划设定的总词数/总进度量(如 739 词) */
  totalAmount?: number;
  /** 每日完成要点(来自 AI 或本地示例) */
  dailyTip: string;
  /** 记忆模式:多轮复习 / 艾宾浩斯记忆曲线 */
  memoryMode?: MemoryMode;
  /** 每日复习策略:动态复习(艾宾浩斯) / 多轮复习 */
  reviewStrategy?: ReviewStrategy;
  /** 多轮复习的轮数:一轮即复习一遍(仅 multi_round 有效) */
  memoryRounds?: number;
  /** 该记忆模式下的额外规划备注(告诉 AI 怎么规划) */
  memoryNotes?: Partial<Record<MemoryMode, string>>;
  /** 时间相关图片(课表/作息图 data URI 列表) */
  timeImages?: string[];
  /** 对时间安排的额外要求(怎么分配每天任务量) */
  timeNote?: string;
  /** 学习范围图片(教材目录/大纲/题库图 data URI 列表) */
  scopeImages?: string[];
  groups: RegularGroup[];
  /** 按学习日顺序排列的每日内容副标题;索引 = 第几个学习日 - 1 */
  dayContents?: PlanDayContent[];
  /** 个别日期的任务量调整:dateKey → groupId → 当天组数;未列出的日期用 groups.dailyAmount */
  dayTargets?: Record<string, Record<string, number>>;
  /** 打卡记录:dateKey → groupId → 已完成组数 */
  progress: Record<string, Record<string, number>>;
  /** 断电保护卡数量,上限 2 张;缺勤时自动消耗一张保住连续天数 */
  protectCards: number;
  /** 已发放保护卡奖励的连续天数里程碑(7 / 14 …) */
  protectRewardStreak: number;
  /** 被保护卡抵消的缺勤学习日(日期键),不打断连续学习天数 */
  protectedDays: string[];
  createdAt: number;
}
