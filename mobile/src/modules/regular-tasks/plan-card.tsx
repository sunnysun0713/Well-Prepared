import { Pressable, StyleSheet, Text, View, type DimensionValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { dateKeyOf, dayIndex, parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import {
  completedInGroup,
  formatDate,
  groupTargetForDay,
  isStudyDay,
  nextStudyDay,
  planEndDateKey,
  progressRatio,
  studyDayIndexOf,
} from './plan';
import type { RegularPlan } from './types';

interface Props {
  plan: RegularPlan;
  today: Date;
  /** 完成某组的一次 */
  onIncrement: (groupId: string) => void;
  onOpenStats: () => void;
  onOpenActions: () => void;
}

/** 计划卡片:标题、总进度、今日任务组(点击完成一组) */
export function PlanCard({ plan, today, onIncrement, onOpenStats, onOpenActions }: Props) {
  const todayKey = dateKeyOf(today);
  const todayIdx = dayIndex(todayKey);
  const startIdx = dayIndex(plan.startDateKey);
  const endIdx = dayIndex(planEndDateKey(plan));
  const started = startIdx != null && todayIdx != null && todayIdx >= startIdx;
  const ended = endIdx != null && todayIdx != null && todayIdx > endIdx;
  const studyToday = isStudyDay(plan, today);
  const ratio = progressRatio(plan);
  const percent = Math.round(ratio * 100);
  // 今日对应的学习日内容副标题(AI 按学习内容生成)
  const studyIndex = studyDayIndexOf(plan, today);
  const todayContent = studyIndex > 0 ? plan.dayContents?.[studyIndex - 1] : undefined;

  const statusText = (() => {
    if (!started) {
      const startDate = parseDateKey(plan.startDateKey);
      return `${startDate ? formatDate(startDate) : plan.startDateKey} 开始`;
    }
    if (ended) return `计划已结束 · 完成 ${percent}%`;
    const next = nextStudyDay(plan, today);
    return next ? `今天休息 · 下个学习日 ${formatDate(next)}` : '今天休息';
  })();

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title} numberOfLines={1}>
          {plan.title}
        </Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={onOpenActions}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="计划设置"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="options-outline" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable
            onPress={onOpenStats}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="学习统计"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="stats-chart-outline" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      <Pressable
        onPress={onOpenStats}
        accessibilityRole="button"
        accessibilityLabel={`总进度 ${percent}%,点击查看统计`}
        style={({ pressed }) => [styles.progressRow, pressed && styles.pressed]}
      >
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${percent}%` as DimensionValue },
            ]}
          />
        </View>
        <Text style={styles.progressText}>{percent}%</Text>
      </Pressable>

      {studyToday ? (
        <View style={styles.groupRow}>
          {plan.groups.map((group) => {
            const groupDone = completedInGroup(plan, todayKey, group);
            const target = groupTargetForDay(plan, todayKey, group);
            const complete = groupDone >= target;
            // 新学组显示当日新学内容,复习组显示当日复习内容;每个副标题对应一组
            const texts = group.label.includes('新')
              ? todayContent?.newTexts
              : group.label.includes('复')
                ? todayContent?.reviewTexts
                : undefined;
            const subtitle = texts?.join('、');
            return (
              <Pressable
                key={group.id}
                onPress={() => onIncrement(group.id)}
                accessibilityRole="button"
                accessibilityLabel={`${group.label} 已完成 ${groupDone} / ${target} 组${
                  complete ? ',已完成' : ',点击完成一组'
                }`}
                style={({ pressed }) => [
                  styles.groupButton,
                  complete && styles.groupButtonDone,
                  pressed && styles.groupButtonPressed,
                ]}
              >
                <View style={styles.groupTopRow}>
                  <Text
                    style={[styles.groupLabel, complete && styles.groupLabelDone]}
                    numberOfLines={1}
                  >
                    {group.label}
                  </Text>
                  <View style={styles.groupCountRow}>
                    <Text
                      style={[styles.groupCountText, complete && styles.groupCountTextDone]}
                    >
                      {groupDone}/{target} 组
                    </Text>
                    {complete ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={16}
                        color={colors.primary}
                      />
                    ) : null}
                  </View>
                </View>
                {subtitle ? (
                  <Text
                    style={[styles.groupSubtitle, complete && styles.groupSubtitleDone]}
                    numberOfLines={1}
                  >
                    {subtitle}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.restPanel}>
          <Ionicons
            name={ended ? 'flag-outline' : started ? 'moon-outline' : 'calendar-outline'}
            size={16}
            color={colors.textSecondary}
          />
          <Text style={styles.restText}>{statusText}</Text>
        </View>
      )}

    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    gap: 10,
    ...shadow.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    flex: 1,
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
    paddingVertical: 2,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  progressText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  groupRow: {
    gap: 10,
    marginTop: 2,
  },
  groupButton: {
    minHeight: 60,
    borderRadius: 18,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    gap: 4,
    ...shadow.raised,
  },
  groupTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupButtonDone: {
    backgroundColor: colors.primarySoft,
    boxShadow: 'none',
  },
  groupButtonPressed: {
    opacity: 0.8,
  },
  groupLabel: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  groupLabelDone: {
    color: colors.primary,
  },
  groupCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  groupCountText: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    fontVariant: ['tabular-nums'],
  },
  groupCountTextDone: {
    color: colors.primary,
  },
  /** 主标题下方的内容副标题:如「学习第二章」「复习第一章」 */
  groupSubtitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  groupSubtitleDone: {
    color: colors.textSecondary,
  },
  restPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 56,
    borderRadius: 18,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 14,
  },
  restText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.6,
  },
});
