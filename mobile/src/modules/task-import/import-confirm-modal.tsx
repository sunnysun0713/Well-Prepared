import { useState } from 'react';
import { AddTaskModal } from '@/components/AddTaskModal';
import { dateLabel } from '@/ai/parse';
import type { ExtractedTask } from '@/ai/types';
import { DEFAULT_REMINDER_SOUND } from '@/data/reminder-sounds';
import { dateKeyOf, parseDateKey, type Task } from '@/data/tasks';
import { useTasks } from '@/data/tasks-context';

export interface ImportPlanReminder {
  remindMinutes: number | null;
  remindSound: string;
  smsRemindMinutes: number | null;
  smsRemindSound: string;
}

interface Props {
  visible: boolean;
  tasks: ExtractedTask[];
  /** 本批识别所用模板的规划提醒(手动确认时预填进表单) */
  plan?: ImportPlanReminder;
  onClose: () => void;
  /** 导入完成后回调实际写入条数与首条任务日期键(供提示跳转) */
  onImport: (count: number, firstDateKey?: string) => void;
}

/** 提取结果 → 任务表单预填值(不写入任务层,真实 id 由新增弹窗生成) */
function formTaskOf(task: ExtractedTask): Task {
  const isSpan = Boolean(task.endDateKey);
  return {
    id: `import-${task.dateKey}-${task.endDateKey ?? 'single'}`,
    title: task.title,
    startTime: task.startTime,
    endTime: task.endTime,
    note: task.note,
    kind: isSpan ? 'span' : 'short',
    startDateKey: isSpan ? task.dateKey : undefined,
    endDateKey: task.endDateKey,
  };
}

/**
 * 手动确认:逐条套用「新增任务」弹窗,长时/短时任务分别显示对应的设置模板。
 * 确认一条即写入一条,最后一条确认后结束;取消/跳过不会写入当前条。
 */
export function ImportConfirmModal({ visible, tasks, plan, onClose, onImport }: Props) {
  const { addTask } = useTasks();
  const [prevVisible, setPrevVisible] = useState(visible);
  const [index, setIndex] = useState(0);
  const [imported, setImported] = useState(0);
  // 实际导入的第一条任务日期键:成功提示点击后跳转到该日
  const [firstDateKey, setFirstDateKey] = useState<string | null>(null);

  // 每次打开从第一条开始
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setIndex(0);
      setImported(0);
      setFirstDateKey(null);
    }
  }

  if (!visible || index >= tasks.length) return null;
  const current = tasks[index];
  const date = parseDateKey(current.dateKey) ?? new Date();
  const isLast = index === tasks.length - 1;

  const finish = (total: number) => {
    if (total > 0) onImport(total, firstDateKey ?? undefined);
    onClose();
  };
  const advance = (nextImported: number) => {
    if (isLast) finish(nextImported);
    else setIndex(index + 1);
  };

  return (
    <AddTaskModal
      key={index}
      visible
      date={date}
      initialTask={{
        ...formTaskOf(current),
        // 把当前所用模板「规划」里的导入提醒预填到表单,用户能看见并随时改
        remindAdvanceMinutes: plan?.remindMinutes ?? undefined,
        remindSound:
          plan?.remindMinutes != null ? (plan.remindSound || DEFAULT_REMINDER_SOUND) : undefined,
        smsRemindAdvanceMinutes: plan?.smsRemindMinutes ?? undefined,
        smsRemindSound:
          plan?.smsRemindMinutes != null
            ? (plan.smsRemindSound || DEFAULT_REMINDER_SOUND)
            : undefined,
      }}
      lockKind
      initialSourceUri={current.sourceImageUris ?? current.sourceImageUri}
      progressText={
        current.endDateKey
          ? `第 ${index + 1} / ${tasks.length} 条`
          : `第 ${index + 1} / ${tasks.length} 条 · ${dateLabel(current.dateKey, new Date())}`
      }
      submitLabel={isLast ? '完成导入' : '下一条'}
      onClose={() => finish(imported)}
      onSkip={() => advance(imported)}
      onSubmit={(task, startDate) => {
        addTask(startDate, task);
        const next = imported + 1;
        setImported(next);
        if (firstDateKey === null) setFirstDateKey(dateKeyOf(startDate));
        advance(next);
      }}
    />
  );
}
