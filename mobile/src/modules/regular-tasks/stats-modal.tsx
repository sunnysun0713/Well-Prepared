import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import {
  completedUnits,
  formatDate,
  planEndDate,
  progressRatio,
  recentDays,
  streakDays,
  totalUnits,
  weekdayText,
  WEEKDAY_LABELS,
  type DayStatus,
} from './plan';
import type { RegularPlan } from './types';

interface Props {
  visible: boolean;
  plan: RegularPlan | null;
  today: Date;
  onClose: () => void;
}

function DayCell({ day }: { day: DayStatus }) {
  return (
    <View style={styles.dayCol}>
      <Text style={styles.weekLabel}>{WEEKDAY_LABELS[day.date.getDay()]}</Text>
      <View
        style={[
          styles.dayCircle,
          day.state === 'done' && styles.dayDone,
          day.state === 'partial' && styles.dayPartial,
          day.state === 'missed' && styles.dayMissed,
          day.state === 'rest' && styles.dayRest,
          day.state === 'outside' && styles.dayOutside,
        ]}
      >
        <Text
          style={[
            styles.dayText,
            day.state === 'done' && styles.dayTextDone,
            day.state === 'partial' && styles.dayTextPartial,
          ]}
        >
          {day.date.getDate()}
        </Text>
      </View>
    </View>
  );
}

/** 学习统计:连续学习天数、总进度、最近 14 天打卡与计划信息 */
export function StatsModal({ visible, plan, today, onClose }: Props) {
  if (!plan) return null;
  const streak = streakDays(plan, today);
  const ratio = progressRatio(plan);
  const percent = Math.round(ratio * 100);
  const done = completedUnits(plan);
  const total = totalUnits(plan);
  const days = recentDays(plan, 14, today);
  const rows = [days.slice(0, 7), days.slice(7, 14)];
  const end = planEndDate(plan);
  const start = parseDateKey(plan.startDateKey);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>学习统计</Text>
          <Text style={styles.subtitle}>{plan.title}</Text>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryBox}>
                <Ionicons name="battery-charging-outline" size={18} color={colors.primary} />
                <Text style={styles.summaryValue}>{streak}</Text>
                <Text style={styles.summaryLabel}>连续天数</Text>
              </View>
              <View style={styles.summaryBox}>
                <Ionicons name="pie-chart-outline" size={18} color={colors.primary} />
                <Text style={styles.summaryValue}>{percent}%</Text>
                <Text style={styles.summaryLabel}>完成进度</Text>
              </View>
            </View>

            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${percent}%` }]} />
            </View>
            <Text style={styles.progressText}>
              已完成 {done} / {total} {plan.unitLabel}
            </Text>

            <Text style={styles.sectionLabel}>最近 14 天</Text>
            {rows.map((row, rowIndex) => (
              <View key={`row-${rowIndex}`} style={styles.weekRow}>
                {row.map((day) => (
                  <DayCell key={day.key} day={day} />
                ))}
              </View>
            ))}
            <View style={styles.legend}>
              <View style={[styles.legendDot, styles.dayDone]} />
              <Text style={styles.legendText}>完成</Text>
              <View style={[styles.legendDot, styles.dayPartial]} />
              <Text style={styles.legendText}>部分</Text>
              <View style={[styles.legendDot, styles.dayMissed]} />
              <Text style={styles.legendText}>未完成</Text>
              <View style={[styles.legendDot, styles.dayRest]} />
              <Text style={styles.legendText}>休息</Text>
            </View>

            <Text style={styles.sectionLabel}>计划信息</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>周期</Text>
              <Text style={styles.infoValue}>
                {start ? formatDate(start) : plan.startDateKey} →{' '}
                {end ? formatDate(end) : '—'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>学习日</Text>
              <Text style={styles.infoValue}>{weekdayText(plan.weekdays)}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>每天时长</Text>
              <Text style={styles.infoValue}>
                {plan.dailyMinutes != null ? `约 ${plan.dailyMinutes} 分钟` : '未设置'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>每日任务</Text>
              <Text style={styles.infoValue}>
                {plan.groups.map((g) => `${g.label} ×${g.dailyAmount} 组`).join(' · ')}
              </Text>
            </View>
          </ScrollView>

          <Pressable style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>关闭</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 390,
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 14,
    gap: 4,
    ...shadow.card,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 6,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    gap: 8,
    paddingBottom: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryBox: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 8,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 4,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  weekLabel: {
    fontSize: 10,
    color: colors.textMuted,
  },
  dayCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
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
  /** 计划范围之外的日期:整体弱化 */
  dayOutside: {
    opacity: 0.3,
  },
  dayText: {
    fontSize: 11,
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
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
    marginTop: 2,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 10,
    color: colors.textMuted,
    marginRight: 6,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 3,
  },
  infoLabel: {
    width: 60,
    fontSize: 12,
    color: colors.textMuted,
  },
  infoValue: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  closeButton: {
    marginTop: 10,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
});
