import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AddTaskModal } from '@/components/AddTaskModal';
import { SpanRemainingPanel } from '@/components/SpanRemainingPanel';
import { TaskCard } from '@/components/TaskCard';
import { TaskViewSwitch } from '@/components/TaskViewSwitch';
import { duplicateTimeTaskIds, type Task } from '@/data/tasks';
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
  const [addOpen, setAddOpen] = useState(false);
  const [spanOpen, setSpanOpen] = useState(false);
  const [editingSpan, setEditingSpan] = useState<Task | null>(null);
  const tasks = getTasks(date);
  const spanTasks = getSpanTasks();
  // 时间重复的任务 id:卡片红框提示
  const conflictIds = duplicateTimeTaskIds(tasks);

  const now = new Date();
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
            {date.getMonth() + 1}月{date.getDate()}日 代办
          </Text>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{spanOpen ? spanTasks.length : tasks.length}</Text>
          </View>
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
      {selectionMode ? null : (
        <TaskViewSwitch
          value={spanOpen ? 'span' : 'day'}
          onChange={(next) => setSpanOpen(next === 'span')}
          style={styles.viewSwitch}
        />
      )}
      {spanOpen ? (
        <SpanRemainingPanel tasks={spanTasks} onPressTask={setEditingSpan} />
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
  countPill: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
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
  viewSwitch: {
    alignSelf: 'flex-start',
    marginBottom: 10,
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
