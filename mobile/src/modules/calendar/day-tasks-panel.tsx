import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AddTaskModal } from '@/components/AddTaskModal';
import { SpanRemainingPanel } from '@/components/SpanRemainingPanel';
import { TaskCard } from '@/components/TaskCard';
import { TaskViewSwitch } from '@/components/TaskViewSwitch';
import { useSpanNotice } from '@/data/span-notice';
import {
  dateKeyOf,
  dayIndex,
  duplicateTimeTaskIds,
  spanBoundariesOn,
  spanCoversDate,
  spanHalfwayMarkerIdsOn,
  spanProgress,
  type Task,
} from '@/data/tasks';
import { useTasks } from '@/data/tasks-context';
import { colors, radius } from '@/theme';

const pad = (n: number) => String(n).padStart(2, '0');

interface Props {
  date: Date;
  /** 跳转到其他日期(长时任务开始/结束日快捷入口) */
  onJumpToDate?: (date: Date) => void;
  /** 多选模式:整卡点击切换选中,隐藏新增入口 */
  selectionMode?: boolean;
  /** 多选模式下已选任务 id */
  selectedIds?: Set<string> | null;
  /** 长按任务进入多选 */
  onLongPressTask?: (id: string) => void;
  /** 多选模式下点按任务切换选中 */
  onToggleSelectTask?: (id: string) => void;
}

/** 选中日期下方的「当日代办事项」面板:展示每日任务模块中该日期的任务 */
export function DayTasksPanel({
  date,
  onJumpToDate,
  selectionMode = false,
  selectedIds,
  onLongPressTask,
  onToggleSelectTask,
}: Props) {
  const { getTasks, getSpanTasks } = useTasks();
  const { unseenMarkers, markSeen } = useSpanNotice();
  const [addOpen, setAddOpen] = useState(false);
  const [spanOpen, setSpanOpen] = useState(false);
  const [editingSpan, setEditingSpan] = useState<Task | null>(null);
  const tasks = getTasks(date);
  const spanTasks = getSpanTasks();
  const now = new Date();
  // 长时任务面板:覆盖当前所选日期的任务 + 尚未开始的任务(灰色「未开始」)
  const visibleSpanTasks = spanTasks.filter(
    (task) =>
      spanCoversDate(task, date) || spanProgress(task, now)?.status === 'pending',
  );
  // 时间重复的任务 id:卡片红框提示
  const conflictIds = duplicateTimeTaskIds(tasks);

  // 当日长时任务起止或进度过半:未看过时在「长时任务」一侧显示红点,点进去后记为已读。
  // 只有现实中已经到达所选日期,才显示该日期的红点;提前翻到未来的里程碑日不提醒。
  const dateKey = dateKeyOf(date);
  const spanMarkerIds = [
    ...spanBoundariesOn(dateKey, spanTasks).map((boundary) => boundary.markerId),
    ...spanHalfwayMarkerIdsOn(dateKey, spanTasks),
  ];
  const selectedDay = dayIndex(dateKey);
  const todayDay = dayIndex(dateKeyOf(new Date()));
  const dayReached =
    selectedDay != null && todayDay != null && selectedDay <= todayDay;
  const spanNotice =
    !spanOpen && dayReached && unseenMarkers(dateKey, spanMarkerIds).length > 0;

  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const nowHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>
            {date.getMonth() + 1}月{date.getDate()}日
          </Text>
          {selectionMode ? null : (
            <TaskViewSwitch
              notice={spanNotice}
              value={spanOpen ? 'span' : 'day'}
              onChange={(next) => {
                const toSpan = next === 'span';
                setSpanOpen(toSpan);
                if (toSpan) markSeen(dateKey, spanMarkerIds);
              }}
            />
          )}
        </View>
        {selectionMode ? null : (
          <Pressable
            onPress={() => setAddOpen(true)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="新增任务"
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={16} color={colors.onPrimary} />
            <Text style={styles.addButtonText}>新增</Text>
          </Pressable>
        )}
      </View>
      {spanOpen ? (
        <SpanRemainingPanel tasks={visibleSpanTasks} onPressTask={setEditingSpan} />
      ) : tasks.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="sunny-outline" size={28} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>当天暂无代办事项</Text>
          <Text style={styles.emptyHint}>点右上角「新增」添加任务</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {tasks.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              past={isToday && t.endTime !== '' && t.endTime < nowHM}
              timeConflict={conflictIds.has(t.id)}
              onJumpToDate={onJumpToDate}
              onLongPress={onLongPressTask ? () => onLongPressTask(t.id) : undefined}
              selectionMode={selectionMode}
              selected={selectedIds?.has(t.id) ?? false}
              onToggleSelect={
                onToggleSelectTask ? () => onToggleSelectTask(t.id) : undefined
              }
            />
          ))}
        </View>
      )}

      <AddTaskModal visible={addOpen} date={date} onClose={() => setAddOpen(false)} />
      <AddTaskModal
        visible={editingSpan !== null}
        editTask={editingSpan ?? undefined}
        onClose={() => setEditingSpan(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 30,
    borderRadius: radius.pill,
    paddingLeft: 8,
    paddingRight: 12,
    backgroundColor: colors.primary,
  },
  addButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.7,
  },
  list: {
    gap: 8,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  emptyHint: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
