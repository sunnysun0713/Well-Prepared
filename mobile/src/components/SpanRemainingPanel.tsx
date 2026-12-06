import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spanProgress, type Task } from '@/data/tasks';
import { colors, radius } from '@/theme';

/** 倒计时文案:天/时/分/秒,每秒刷新一次 */
function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (days > 0) {
    return hours > 0
      ? `${days} 天 ${hours} 小时 ${mins} 分 ${secs} 秒`
      : `${days} 天 ${mins} 分 ${secs} 秒`;
  }
  return hours > 0
    ? `${hours} 小时 ${mins} 分 ${secs} 秒`
    : `${mins} 分 ${secs} 秒`;
}

interface Props {
  /** 覆盖当前所选日期的长时任务 */
  tasks: Task[];
  /** 点卡片进入编辑 */
  onPressTask?: (task: Task) => void;
}

/** 「长时任务」面板:剩余时长与进度条 */
export function SpanRemainingPanel({ tasks, onPressTask }: Props) {
  // 每秒刷新一次,让剩余时间以倒计时形式跳动
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (tasks.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>暂无长时任务</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {tasks.map((task) => {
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
        // 进度条:填充宽度 = 已进行时间比例,随时间增长;百分比紧随进度条右侧。
        // 未开始时保留一条细线,避免看起来像没有进度条。
        const percent = Math.round(
          Math.min(1, progress.elapsedMs / progress.totalMs) * 100,
        );
        const width = `${Math.max(2, percent)}%` as const;
        // 备注行右侧:剩余时间倒计时(未开始/已结束按状态显示)
        const remainText =
          progress.status === 'overdue'
            ? '已结束'
            : progress.status === 'pending'
              ? `未开始 · ${formatCountdown(progress.remainingMs)}`
              : `剩余 ${formatCountdown(progress.remainingMs)}`;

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
