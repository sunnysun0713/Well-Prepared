import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { dateKeyOf } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import {
  completedInGroup,
  isDayCompleted,
  isStudyDay,
  recentDays,
  streakDays,
  WEEKDAY_LABELS,
} from './plan';
import type { RegularPlan } from './types';

interface Props {
  plan: RegularPlan;
  today: Date;
  onPress: () => void;
}

/** 每日重充电:连续学习天数 + 最近 7 天打卡状态 */
export function StreakCard({ plan, today, onPress }: Props) {
  const streak = streakDays(plan, today);
  const days = recentDays(plan, 7, today);
  const todayKey = dateKeyOf(today);
  const todayStudy = isStudyDay(plan, today);
  const todayDone = isDayCompleted(plan, todayKey);
  const todayDoneGroups = plan.groups.reduce(
    (sum, group) => sum + completedInGroup(plan, todayKey, group),
    0,
  );
  const todayTotalGroups = plan.groups.reduce((sum, group) => sum + group.dailyAmount, 0);

  const hint = !todayStudy
    ? '今天休息,明天继续充电'
    : todayDone
      ? '今日已充电,保持连续!'
      : todayDoneGroups > 0
        ? `今日已充 ${Math.round((todayDoneGroups / Math.max(todayTotalGroups, 1)) * 100)}%,继续完成剩余要求`
        : '完成今日要求即可充电';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`每日重充电,连续学习 ${streak} 天,点击查看统计`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.headerRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="battery-charging-outline" size={20} color={colors.primary} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.label}>每日重充电</Text>
          <Text style={styles.value}>
            {streak > 0 ? `连续学习 ${streak} 天` : '从今天开始充电'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </View>

      <View style={styles.weekRow}>
        {days.map((day) => {
          const isToday = day.key === todayKey;
          return (
            <View key={day.key} style={styles.dayCol}>
              <Text style={[styles.weekLabel, isToday && styles.weekLabelToday]}>
                {WEEKDAY_LABELS[day.date.getDay()]}
              </Text>
              <View
                style={[
                  styles.dayCircle,
                  day.state === 'done' && styles.dayDone,
                  day.state === 'partial' && styles.dayPartial,
                  day.state === 'missed' && styles.dayMissed,
                  day.state === 'rest' && styles.dayRest,
                  day.state === 'outside' && styles.dayOutside,
                  day.state === 'protected' && styles.dayProtected,
                  isToday && styles.dayToday,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    day.state === 'done' && styles.dayTextDone,
                    day.state === 'partial' && styles.dayTextPartial,
                    day.state === 'protected' && styles.dayTextProtected,
                  ]}
                >
                  {day.date.getDate()}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      <Text style={styles.hint}>{hint}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 12,
    ...shadow.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  value: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 4,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  weekLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  weekLabelToday: {
    color: colors.primary,
    fontWeight: '700',
  },
  dayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayDone: {
    backgroundColor: colors.primary,
  },
  dayPartial: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  dayMissed: {
    backgroundColor: colors.surfaceMuted,
  },
  dayRest: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  /** 计划范围之外的日期:整体弱化,不表示休息或漏签 */
  dayOutside: {
    opacity: 0.3,
  },
  /** 保护卡抵消的缺勤日:浅紫底,不打断连续 */
  dayProtected: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  dayToday: {
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
  },
  dayText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  dayTextDone: {
    color: colors.onPrimary,
  },
  dayTextPartial: {
    color: colors.warningText,
  },
  dayTextProtected: {
    color: colors.primary,
    fontWeight: '600',
  },
  hint: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
});
