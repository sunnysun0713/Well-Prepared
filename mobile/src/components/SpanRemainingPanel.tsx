import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spanDateRangeLabel, spanProgress, type Task } from '@/data/tasks';
import { colors, radius } from '@/theme';

/** 倒计时文案:只显示天与小时 */
function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  return `${hours} 小时`;
}

interface Props {
  /** 覆盖当前所选日期的长时任务 */
  tasks: Task[];
  /** 点卡片进入编辑 */
  onPressTask?: (task: Task) => void;
}

/** 「长时任务」面板:剩余时长与进度条 */
export function SpanRemainingPanel({ tasks, onPressTask }: Props) {
  // 每 30 秒刷新一次,倒计时按小时推进
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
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
        // 进度条右侧的倒计时:已结束显示状态文字,其余显示天/小时
        const remainText =
          progress.status === 'overdue'
            ? '已结束'
            : formatCountdown(progress.remainingMs);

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
                <Text style={[styles.countdown, { color }]} numberOfLines={1}>
                  {remainText}
                </Text>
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
              <Text style={styles.dateRange} numberOfLines={1}>
                ({spanDateRangeLabel(task)})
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
  /** 备注与起止日期同一行:备注在左,日期右对齐并主色加粗 */
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaSpacer: {
    flex: 1,
  },
  dateRange: {
    flexShrink: 0,
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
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
  /** 进度条右侧:倒计时(替换原百分比) */
  countdown: {
    fontSize: 11,
    fontWeight: '700',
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
