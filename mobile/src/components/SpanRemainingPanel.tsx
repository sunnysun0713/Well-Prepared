import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRemaining, spanProgress, type Task } from '@/data/tasks';
import { colors, radius } from '@/theme';

interface Props {
  /** 覆盖当前所选日期的长时任务 */
  tasks: Task[];
  /** 点卡片进入编辑 */
  onPressTask?: (task: Task) => void;
}

/** 「长时任务」面板:剩余时长与进度条 */
export function SpanRemainingPanel({ tasks, onPressTask }: Props) {
  const now = new Date();

  if (tasks.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>暂无长时任务</Text>
      </View>
    );
  }

  // 未开始的任务统一排在最下面,并按开始时间先后排列;其余保持传入顺序
  const ordered = [...tasks].sort((a, b) => {
    const progressA = spanProgress(a, now);
    const progressB = spanProgress(b, now);
    const pendingA = progressA?.status === 'pending';
    const pendingB = progressB?.status === 'pending';
    if (pendingA !== pendingB) return pendingA ? 1 : -1;
    if (pendingA && pendingB && progressA && progressB) {
      return progressA.startAt.getTime() - progressB.startAt.getTime();
    }
    return 0;
  });

  return (
    <View style={styles.list}>
      {ordered.map((task) => {
        const progress = spanProgress(task, now);
        if (!progress) return null;
        const nearEnd = progress.remainingMs <= progress.totalMs * 0.2;
        const color =
          progress.status === 'overdue'
            ? colors.danger
            : progress.status === 'pending'
              ? colors.textMuted
              : nearEnd
                ? colors.warning
                : colors.primary;
        // 倒计时进度条:填充宽度 = 剩余时间比例,随时间变短;已结束时清空。
        // 进行中剩余的极短进度仍保留一条细线,避免看起来像尚未开始。
        const percent = Math.round(progress.remainingRatio * 100);
        const width = `${
          progress.status === 'overdue' ? 0 : Math.max(2, percent)
        }%` as const;
        // 备注行右侧:剩余时间(未开始/已结束按状态显示)
        const remainText =
          progress.status === 'overdue'
            ? '已结束'
            : progress.status === 'pending'
              ? '未开始'
              : `剩余 ${formatRemaining(progress.remainingMs)}`;

        return (
          <Pressable
            key={task.id}
            onPress={() => onPressTask?.(task)}
            accessibilityRole="button"
            accessibilityLabel={`编辑长时任务 ${task.title}`}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <View style={styles.topRow}>
              <Text style={styles.title} numberOfLines={1}>
                {task.title}
              </Text>
              <View style={styles.progressWrap}>
                <View style={styles.track}>
                  <View style={[styles.fill, { width, backgroundColor: color }]} />
                </View>
                <Text style={[styles.percent, { color }]}>{percent}%</Text>
              </View>
            </View>
            <View style={styles.metaRow}>
              {task.note ? (
                <Text style={styles.note} numberOfLines={1}>
                  {task.note}
                </Text>
              ) : (
                <View style={styles.metaSpacer} />
              )}
              <Text
                style={[
                  styles.remainText,
                  progress.status === 'overdue' && styles.remainOverdue,
                  progress.status === 'pending' && styles.remainPending,
                ]}
                numberOfLines={1}
              >
                {remainText}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 8,
    marginBottom: 10,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  pressed: {
    opacity: 0.65,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  /** 备注与剩余时间同一行:备注在左,剩余时间右对齐并主色加粗 */
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaSpacer: {
    flex: 1,
  },
  remainText: {
    flexShrink: 0,
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  /** 已结束:剩余时间文案改为红色 */
  remainOverdue: {
    color: colors.danger,
  },
  /** 未开始:时间位置显示灰色「未开始」 */
  remainPending: {
    color: colors.textMuted,
  },
  title: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  /** 标题右侧:短而粗的进度条 + 百分比 */
  progressWrap: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  percent: {
    minWidth: 34,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  note: {
    flex: 1,
    fontSize: 11,
    color: colors.textSecondary,
  },
  track: {
    width: 52,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 14,
    marginBottom: 10,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  emptyText: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
