import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cancelAllTaskReminders, cancelTaskReminder, syncTaskReminder } from '@/notifications';
import { pullState, pushState, syncEnabled } from './sync';
import { deleteTaskSources, transferTaskSources } from './task-sources';
import {
  buildInitialTasks,
  buildSpanMarkers,
  dateKeyOf,
  isSameTaskIdentity,
  isSpanTask,
  migrateSpanMarkers,
  type Task,
  type TasksState,
} from './tasks';

/** 本地存档键;数据结构变化时改版本号,避免读到旧格式 */
const STORAGE_KEY = 'tasks-state-v1';
/** 存档修改时间戳键:云同步冲突判定用,与任务存档分开存,不改存档格式 */
const UPDATED_AT_KEY = 'tasks-updatedAt-v1';

type Action =
  | { type: 'REPLACE'; state: TasksState }
  | { type: 'ADD_TASK'; dateKey: string; task: Task }
  | { type: 'UPDATE_TASK'; id: string; patch: Partial<Omit<Task, 'id'>>; moveToDateKey?: string }
  | { type: 'DELETE_TASKS'; ids: string[] };

/** 移除长时任务派生出的开始 / 结束短时任务 */
function withoutMarkers(state: TasksState, parentId: string): TasksState {
  const next: TasksState = {};
  for (const [key, tasks] of Object.entries(state)) {
    const kept = tasks.filter((task) => task.parentId !== parentId);
    if (kept.length > 0) next[key] = kept;
  }
  return next;
}

/** 追加长时任务派生出的开始 / 结束短时任务 */
function withMarkers(state: TasksState, span: Task): TasksState {
  const next: TasksState = { ...state };
  for (const { dateKey, task } of buildSpanMarkers(span)) {
    next[dateKey] = [...(next[dateKey] ?? []), task];
  }
  return next;
}

/**
 * 批量删除时要移除的任务 id。
 * 长时任务连同派生的开始 / 结束任务整组删除;选中派生任务时也回到所属长时任务。
 */
function taskRemovalIds(state: TasksState, ids: string[]): Set<string> {
  const allTasks = Object.values(state).flat();
  const removeIds = new Set<string>();
  for (const id of ids) {
    const target = allTasks.find((task) => task.id === id);
    const rootId = target?.parentId ?? id;
    removeIds.add(id);
    removeIds.add(rootId);
    for (const task of allTasks) {
      if (task.parentId === rootId) removeIds.add(task.id);
    }
  }
  return removeIds;
}

/**
 * 查找 state 中与新任务相同的已有任务 id(含其派生的开始/结束标记 id)。
 * 录入重复任务时以最新为准,先把旧任务整组移除再写入新任务。
 */
function duplicateTaskRemovalIds(
  state: TasksState,
  incomingDateKey: string,
  incoming: Task,
): Set<string> {
  const matchedRoots: string[] = [];
  for (const [key, tasks] of Object.entries(state)) {
    for (const existing of tasks) {
      if (existing.id === incoming.id) continue;
      if (isSameTaskIdentity(key, existing, incomingDateKey, incoming)) {
        matchedRoots.push(existing.id);
      }
    }
  }
  if (matchedRoots.length === 0) return new Set<string>();
  return taskRemovalIds(state, matchedRoots);
}

function reducer(state: TasksState, action: Action): TasksState {
  switch (action.type) {
    case 'REPLACE':
      return action.state;
    case 'ADD_TASK': {
      // 检测到相同任务时以最新录入为准,先移除旧的重复任务(含派生标记)
      const duplicateIds = duplicateTaskRemovalIds(state, action.dateKey, action.task);
      const cleaned: TasksState =
        duplicateIds.size > 0
          ? Object.fromEntries(
              Object.entries(state)
                .map(
                  ([key, tasks]) =>
                    [key, tasks.filter((t) => !duplicateIds.has(t.id))] as const,
                )
                .filter(([, tasks]) => tasks.length > 0),
            )
          : state;
      let next: TasksState = {
        ...cleaned,
        [action.dateKey]: [...(cleaned[action.dateKey] ?? []), action.task],
      };
      // 长时任务同时生成开始日 / 结束日的短时任务
      if (isSpanTask(action.task)) next = withMarkers(next, action.task);
      return next;
    }
    case 'UPDATE_TASK': {
      const { id, patch, moveToDateKey } = action;
      let sourceKey: string | null = null;
      let current: Task | null = null;
      for (const [key, tasks] of Object.entries(state)) {
        const found = tasks.find((t) => t.id === id);
        if (found) {
          sourceKey = key;
          current = found;
          break;
        }
      }
      if (!current || sourceKey === null) return state;
      const updated: Task = { ...current, ...patch };
      const targetKey = moveToDateKey ?? sourceKey;
      // 编辑后若与其它已有任务变成相同任务,同样以最新修改为准移除旧重复任务
      const duplicateIds = duplicateTaskRemovalIds(state, targetKey, updated);
      // 长时任务改名 / 改期 / 改时间时,旧派生任务先移除,保存后重新生成
      let next: TasksState = current.kind === 'span' ? withoutMarkers(state, id) : { ...state };
      if (duplicateIds.size > 0) {
        next = Object.fromEntries(
          Object.entries(next)
            .map(
              ([key, tasks]) =>
                [key, tasks.filter((t) => !duplicateIds.has(t.id))] as const,
            )
            .filter(([, tasks]) => tasks.length > 0),
        );
      }
      // 起始日期变化(仅跨多天任务)时把任务移到新的日期分组
      if (moveToDateKey && moveToDateKey !== sourceKey) {
        const remain = (next[sourceKey] ?? []).filter((t) => t.id !== id);
        if (remain.length > 0) next[sourceKey] = remain;
        else delete next[sourceKey];
        next[moveToDateKey] = [...(next[moveToDateKey] ?? []), updated];
      } else {
        next[sourceKey] = (next[sourceKey] ?? []).map((t) => (t.id === id ? updated : t));
      }
      if (isSpanTask(updated)) next = withMarkers(next, updated);
      return next;
    }
    case 'DELETE_TASKS': {
      // 删除长时任务或它派生的任一开始/结束任务时,整组(长时任务 + 起止两条)一起删除
      const removeIds = taskRemovalIds(state, action.ids);
      // 删除后为空的日期键一并移除,保持存档整洁
      return Object.fromEntries(
        Object.entries(state)
          .map(
            ([key, tasks]) =>
              [key, tasks.filter((t) => !removeIds.has(t.id))] as const,
          )
          .filter(([, tasks]) => tasks.length > 0),
      );
    }
  }
}

interface TasksContextValue {
  /** 某天的短时任务(长时任务及派生的开始/结束标记不在当日列表展示),按起始时间升序 */
  getTasks: (date: Date) => Task[];
  /** 全部跨多天任务(无论是否覆盖某天,始终在长时任务面板展示) */
  getSpanTasks: () => Task[];
  /** 按 id 查找任务(派生任务据此找到所属长时任务) */
  getTaskById: (id: string) => Task | null;
  /** 查任务所属的日期分组键;找不到返回 null(编辑弹窗据此回显短时任务日期) */
  getTaskDateKey: (id: string) => string | null;
  /** 在指定日期新增任务 */
  addTask: (date: Date, task: Task) => void;
  /** 按任务 id 更新;跨多天任务改变开始日期时传 moveToDateKey 迁移分组 */
  updateTask: (id: string, patch: Partial<Omit<Task, 'id'>>, moveToDateKey?: string) => void;
  /** 按任务 id 删除 */
  deleteTask: (id: string) => void;
  /** 批量删除;长时任务与派生的开始/结束任务整组删除 */
  deleteTasks: (ids: string[]) => void;
}

const TasksContext = createContext<TasksContextValue | null>(null);

/** 重排某状态下全部任务的提醒(启动水合与云端合并后共用,先清旧排程防幽灵闹钟) */
async function resyncAllReminders(state: TasksState): Promise<void> {
  await cancelAllTaskReminders();
  for (const [key, tasks] of Object.entries(state)) {
    for (const task of tasks) {
      if (isSpanTask(task)) continue;
      void syncTaskReminder(key, task);
    }
  }
}

/** 同步单条或长时任务整组的提醒 */
function syncTaskOrSpanReminders(dateKey: string, task: Task): void {
  if (isSpanTask(task)) {
    void cancelTaskReminder(task.id);
    for (const marker of buildSpanMarkers(task)) {
      void syncTaskReminder(marker.dateKey, marker.task);
    }
  } else {
    void syncTaskReminder(dateKey, task);
  }
}

/** 任务状态提供者:AsyncStorage 本地持久化;配置云同步后与云端按时间戳取新合并 */
export function TasksProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, buildInitialTasks);
  // 本地存档读取完成后才允许回写,避免用示例数据覆盖存档
  const [hydrated, setHydrated] = useState(false);
  // 存档最后修改时间戳:云同步冲突判定用
  const [updatedAt, setUpdatedAt] = useState(0);
  // 云端合并引起的状态替换跳过一次上传,避免把自己刚拉下来的数据又推回去
  const skipPushRef = useRef(false);
  // 上传防抖计时器
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 启动时读取本地存档;已配置云同步时与云端合并(时间戳取新)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let raw: string | null = null;
      try {
        raw = await AsyncStorage.getItem(STORAGE_KEY);
      } catch {
        raw = null;
      }
      let localState: TasksState | null = null;
      if (raw) {
        try {
          const parsed = migrateSpanMarkers(JSON.parse(raw) as TasksState);
          dispatch({ type: 'REPLACE', state: parsed });
          localState = parsed;
          // 启动时按存档重排全部提醒(覆盖本功能上线前只存了数字的旧任务)
          resyncAllReminders(parsed);
        } catch {
          // 存档损坏时继续使用示例数据
        }
      }
      let localUpdatedAt = 0;
      try {
        const rawUpdatedAt = await AsyncStorage.getItem(UPDATED_AT_KEY);
        const n = Number(rawUpdatedAt);
        if (rawUpdatedAt && Number.isFinite(n) && n > 0) localUpdatedAt = n;
      } catch {
        // 读不到时间戳按旧存档处理,下方顺延为当前时间
      }
      // 本功能上线前的存档没有时间戳:视为刚修改过,避免被云端旧数据覆盖
      if (localState && localUpdatedAt === 0) {
        localUpdatedAt = Date.now();
      }
      setUpdatedAt(localUpdatedAt);

      if (!cancelled && syncEnabled()) {
        const remote = await pullState();
        if (!cancelled) {
          if (!remote) {
            // 云端暂无数据:上传本地存档
            if (localState) void pushState(localState, localUpdatedAt);
          } else if (remote.updatedAt > localUpdatedAt) {
            // 云端较新:整体替换本地并重排提醒,跳过本次上传
            const remoteState = migrateSpanMarkers(remote.state as TasksState);
            dispatch({ type: 'REPLACE', state: remoteState });
            setUpdatedAt(remote.updatedAt);
            resyncAllReminders(remoteState);
            skipPushRef.current = true;
          } else if (localState) {
            // 本地较新或时间戳相同:以上传本地为准
            void pushState(localState, localUpdatedAt);
          }
        }
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 状态变化时自动保存
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {
      // 保存失败不影响本次使用,下次变更时重试
    });
  }, [hydrated, state]);

  // 时间戳变化时持久化(用户操作与水合时都会走到)
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(UPDATED_AT_KEY, String(updatedAt)).catch(() => {
      // 保存失败不影响本次使用,下次变更时重试
    });
  }, [hydrated, updatedAt]);

  // 状态或时间戳变化时防抖上传云端;云端按时间戳取新,旧数据不会覆盖新数据
  useEffect(() => {
    if (!hydrated) return;
    // 云端合并引起的状态替换跳过本次上传,避免把刚拉下来的数据又推回去
    if (skipPushRef.current) {
      skipPushRef.current = false;
      return;
    }
    if (!syncEnabled() || updatedAt <= 0) return;
    pushTimerRef.current = setTimeout(() => {
      void pushState(state, updatedAt);
    }, 2000);
    return () => {
      if (pushTimerRef.current !== null) clearTimeout(pushTimerRef.current);
    };
  }, [hydrated, state, updatedAt]);

  const getTasks = useCallback(
    (date: Date) => {
      // 长时任务及其派生的开始/结束标记只在「长时任务」面板/日历圆点中体现
      const direct = state[dateKeyOf(date)] ?? [];
      // 按起始时间升序;时间重复时按录入先后(数组顺序)稳定排列
      return direct
        .filter((task) => !isSpanTask(task) && !task.parentId)
        .map((task, index) => ({ task, index }))
        .sort(
          (a, b) =>
            a.task.startTime.localeCompare(b.task.startTime) || a.index - b.index,
        )
        .map(({ task }) => task);
    },
    [state],
  );

  /** 全部跨多天任务(不按日期过滤,面板里始终展示) */
  const getSpanTasks = useCallback(() => {
    const result: Task[] = [];
    const seen = new Set<string>();
    for (const tasks of Object.values(state)) {
      for (const task of tasks) {
        if (seen.has(task.id) || !isSpanTask(task)) continue;
        seen.add(task.id);
        result.push(task);
      }
    }
    return result.sort((a, b) =>
      (a.startDateKey ?? '').localeCompare(b.startDateKey ?? '') ||
      a.startTime.localeCompare(b.startTime),
    );
  }, [state]);

  /** 按 id 查找任务;不存在时返回 null */
  const getTaskById = useCallback(
    (id: string) => {
      for (const tasks of Object.values(state)) {
        const found = tasks.find((task) => task.id === id);
        if (found) return found;
      }
      return null;
    },
    [state],
  );

  /** 按 id 查找任务所属日期分组键;不存在时返回 null */
  const getTaskDateKey = useCallback(
    (id: string) => {
      for (const [key, tasks] of Object.entries(state)) {
        if (tasks.some((task) => task.id === id)) return key;
      }
      return null;
    },
    [state],
  );

  const addTask = useCallback(
    (date: Date, task: Task) => {
      const key = dateKeyOf(date);
      // 若已有相同任务,先取消旧任务的提醒,并把旧任务的来源图片迁移到新任务(新图随后依次追加在下一页)
      const duplicateIds = duplicateTaskRemovalIds(state, key, task);
      if (duplicateIds.size > 0) {
        for (const id of duplicateIds) void cancelTaskReminder(id);
        void transferTaskSources([...duplicateIds], task.id);
      }
      dispatch({ type: 'ADD_TASK', dateKey: key, task });
      setUpdatedAt(Date.now());
      // 有提醒时排程本地通知(长时任务排程到派生的开始/结束任务)
      syncTaskOrSpanReminders(key, task);
    },
    [state],
  );

  const updateTask = useCallback(
    (id: string, patch: Partial<Omit<Task, 'id'>>, moveToDateKey?: string) => {
      dispatch({ type: 'UPDATE_TASK', id, patch, moveToDateKey });
      setUpdatedAt(Date.now());
      // 找到任务所属日期,按更新后的完整任务重排提醒;长时任务重排其开始/结束派生任务
      for (const [key, tasks] of Object.entries(state)) {
        const current = tasks.find((t) => t.id === id);
        if (current) {
          const updated: Task = { ...current, ...patch };
          const targetKey = moveToDateKey ?? key;
          const duplicateIds = duplicateTaskRemovalIds(state, targetKey, updated);
          if (duplicateIds.size > 0) {
            for (const dupId of duplicateIds) void cancelTaskReminder(dupId);
            void transferTaskSources([...duplicateIds], id);
          }
          if (current.kind === 'span' && !isSpanTask(updated)) {
            void cancelTaskReminder(`${id}-start`);
            void cancelTaskReminder(`${id}-end`);
          }
          syncTaskOrSpanReminders(targetKey, updated);
          break;
        }
      }
    },
    [state],
  );

  const deleteTasks = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      // 取消整组任务的提醒:长时任务自身 + 派生的开始 / 结束任务
      const removeIds = taskRemovalIds(state, ids);
      for (const id of removeIds) void cancelTaskReminder(id);
      dispatch({ type: 'DELETE_TASKS', ids });
      setUpdatedAt(Date.now());
      // 任务删除后,它的来源截图也一并清理
      void deleteTaskSources([...removeIds]);
    },
    [state],
  );

  const deleteTask = useCallback((id: string) => deleteTasks([id]), [deleteTasks]);

  const value = useMemo(
    () => ({
      getTasks,
      getSpanTasks,
      getTaskById,
      getTaskDateKey,
      addTask,
      updateTask,
      deleteTask,
      deleteTasks,
    }),
    [
      getTasks,
      getSpanTasks,
      getTaskById,
      getTaskDateKey,
      addTask,
      updateTask,
      deleteTask,
      deleteTasks,
    ],
  );

  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>;
}

export function useTasks(): TasksContextValue {
  const ctx = useContext(TasksContext);
  if (!ctx) {
    throw new Error('useTasks 必须在 TasksProvider 内使用');
  }
  return ctx;
}
