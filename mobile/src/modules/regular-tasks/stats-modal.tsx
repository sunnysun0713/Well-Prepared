import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { dateKeyOf, dayIndex } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import {
  hasAnyProgress,
  isDayCompleted,
  MAX_PROTECT_CARDS,
  planEndDateKey,
  PROTECT_REWARD_DAYS,
  protectInfo,
  streakDays,
  WEEKDAY_LABELS,
} from './plan';
import type { RegularPlan } from './types';

interface Props {
  visible: boolean;
  plan: RegularPlan | null;
  today: Date;
  onClose: () => void;
}

/** 周日 → 周六的蓝色渐变端点:从深到浅 */
const WEEK_BLUE_STOPS = [
  '#1E3A8A',
  '#1D4ED8',
  '#2563EB',
  '#3B82F6',
  '#60A5FA',
  '#8FC1FB',
  '#BFDCFE',
  '#E6F2FF',
];

/** 深蓝底用白字,浅蓝底用深色字 */
function dayTextColor(weekPos: number): string {
  return weekPos <= 2 ? '#FFFFFF' : '#12306E';
}

interface DayInfo {
  day: number;
  key: string;
  isToday: boolean;
  /** 有任意学习进度:日历上连成紫色条 */
  studied: boolean;
  completed: boolean;
  inPlan: boolean;
  /** 被保护卡抵消的缺勤日 */
  protectedDay: boolean;
  /** 周日=0 … 周六=6,用于周日到周六的蓝色渐变 */
  weekPos: number;
}

/** 学习统计:顶部连续天数 + 月历打卡带 + 今日充电进度 */
export function StatsModal({ visible, plan, today, onClose }: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  // 每次打开回到当月(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setViewYear(today.getFullYear());
      setViewMonth(today.getMonth());
    }
  }

  if (!plan) return null;

  const streak = streakDays(plan, today);
  const startIdx = dayIndex(plan.startDateKey);
  const endIdx = dayIndex(planEndDateKey(plan));

  // 当月网格:周日起始,固定 6 行
  const leading = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length < 42) cells.push(null);

  const infoOf = (day: number): DayInfo => {
    const date = new Date(viewYear, viewMonth, day);
    const key = dateKeyOf(date);
    const idx = dayIndex(key);
    const inPlan =
      startIdx != null && idx != null && endIdx != null && idx >= startIdx && idx <= endIdx;
    return {
      day,
      key,
      isToday:
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate(),
      studied: hasAnyProgress(plan, key),
      completed: isDayCompleted(plan, key),
      inPlan,
      protectedDay: plan.protectedDays.includes(key),
      weekPos: date.getDay(),
    };
  };

  const infos = cells.map((day) => (day === null ? null : infoOf(day)));
  const protect = protectInfo(plan, today);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };
  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* 遮罩是卡片的兄弟层,点空白处关闭 */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <LinearGradient
          colors={['#E4F0FF', '#F3F9FF', '#FFFFFF']}
          locations={[0, 0.5, 1]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.card}
        >
          {/* 顶部:连续不断电(蓝色渐变) */}
          <LinearGradient
            colors={['#C4DDFF', '#E9F3FF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="返回"
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </Pressable>

            <View style={styles.heroBody}>
              <View style={styles.streakRow}>
                <Text style={styles.streakValue}>{streak}</Text>
                <Text style={styles.streakUnit}>天</Text>
              </View>
              <Text style={styles.streakLabel}>连续不断电</Text>
            </View>

            <View style={styles.boltWrap}>
              <Ionicons name="flash" size={30} color={colors.onPrimary} />
            </View>
          </LinearGradient>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {/* 月历:连续学习日连成紫色打卡带 */}
            <View style={styles.calendarCard}>
              <View style={styles.monthRow}>
                <Text style={styles.monthTitle}>
                  {viewYear}年{viewMonth + 1}月
                </Text>
                <View style={styles.monthArrows}>
                  <Pressable
                    onPress={goPrevMonth}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="上个月"
                    style={({ pressed }) => [styles.arrowButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="chevron-back" size={18} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable
                    onPress={goNextMonth}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="下个月"
                    style={({ pressed }) => [styles.arrowButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.weekHeaderRow}>
                {WEEKDAY_LABELS.map((label) => (
                  <View key={label} style={styles.weekHeaderCell}>
                    <Text style={styles.weekHeaderText}>{label}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.grid}>
                {infos.map((info, index) => {
                  if (!info) return <View key={`blank-${index}`} style={styles.cell} />;
                  // 同一周内相邻的学习日/保护日连成一条打卡带;今天用圆球展示,不参与连接
                  const prev = index % 7 > 0 ? infos[index - 1] : null;
                  const next = index % 7 < 6 ? infos[index + 1] : null;
                  const protectedDay = info.protectedDay && !info.isToday;
                  const barDay = (info.studied || protectedDay) && !info.isToday;
                  // 相邻日子也有色块(已学习或被保护)时才相连
                  const connects = (day: DayInfo | null) =>
                    Boolean(day && !day.isToday && (day.studied || day.protectedDay));
                  const leftConnected = Boolean(barDay && connects(prev));
                  const rightConnected = Boolean(barDay && connects(next));
                  const outside = !info.inPlan;
                  const gradient: [string, string] = [
                    WEEK_BLUE_STOPS[info.weekPos],
                    WEEK_BLUE_STOPS[info.weekPos + 1],
                  ];
                  const textColor = dayTextColor(info.weekPos);
                  return (
                    <View key={info.key} style={styles.cell}>
                      {barDay ? (
                        <LinearGradient
                          colors={gradient}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={[
                            styles.dayBar,
                            leftConnected && styles.barMergeLeft,
                            rightConnected && styles.barMergeRight,
                            info.studied && !info.completed && styles.dayBarPartial,
                          ]}
                        />
                      ) : null}

                      {/* 断电(被保护)的一天:电池形状,内部填充当日颜色,与色块相连 */}
                      {protectedDay ? (
                        <View style={styles.batteryWrap}>
                          <View style={styles.batteryCap} />
                          <LinearGradient
                            colors={gradient}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.batteryBody}
                          >
                            <Text
                              style={[styles.dayText, styles.dayTextStrong, { color: textColor }]}
                            >
                              {info.day}
                            </Text>
                          </LinearGradient>
                        </View>
                      ) : info.isToday ? (
                        info.studied ? (
                          <LinearGradient
                            colors={gradient}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.todayBall}
                          >
                            <Text
                              style={[styles.dayText, styles.dayTextStrong, { color: textColor }]}
                            >
                              {info.day}
                            </Text>
                          </LinearGradient>
                        ) : (
                          <View style={[styles.todayBall, styles.todayBallEmpty]}>
                            <Text style={[styles.dayText, styles.dayTextStrong]}>
                              {info.day}
                            </Text>
                          </View>
                        )
                      ) : (
                        <View style={styles.dayInner}>
                          <Text
                            style={[
                              styles.dayText,
                              outside && styles.dayTextOutside,
                              info.studied && styles.dayTextStrong,
                              info.studied && { color: textColor },
                            ]}
                          >
                            {info.day}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>

            {/* 底部:断电保护卡 */}
            <View style={styles.protectCard}>
              <View style={styles.protectTop}>
                <View style={styles.protectIcon}>
                  <Ionicons name="flash" size={26} color={colors.primary} />
                </View>
                <View style={styles.protectText}>
                  <View style={styles.protectTitleRow}>
                    <Text style={styles.protectTitle}>断电保护卡</Text>
                    <View style={styles.protectBadge}>
                      <Text style={styles.protectBadgeText}>
                        {protect.cards}/{MAX_PROTECT_CARDS}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.protectDesc}>
                    忘记学习时自动消耗 1 张,保住连续天数;每连续打卡{' '}
                    {PROTECT_REWARD_DAYS} 天恢复 1 张,最多 {MAX_PROTECT_CARDS} 张
                  </Text>
                </View>
              </View>
              <View style={styles.protectFooter}>
                <Text style={styles.protectFooterLabel}>
                  {protect.full
                    ? '已装备上限,继续保持'
                    : `再连续 ${protect.remaining} 天恢复 1 张`}
                </Text>
                <View style={styles.slots}>
                  {Array.from({ length: MAX_PROTECT_CARDS }, (_, index) => (
                    <View
                      key={index}
                      style={[styles.slot, index < protect.cards && styles.slotFilled]}
                    >
                      <Ionicons
                        name="flash"
                        size={11}
                        color={index < protect.cards ? colors.onPrimary : colors.textMuted}
                      />
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </ScrollView>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '92%',
    borderRadius: 24,
    overflow: 'hidden',
    ...shadow.card,
  },
  hero: {
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 18,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  heroBody: {
    marginTop: 4,
    paddingLeft: 4,
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  streakValue: {
    fontSize: 60,
    lineHeight: 64,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  streakUnit: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 10,
  },
  streakLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  /** 右侧装饰闪电:紫色圆底 + 轻微倾斜 */
  boltWrap: {
    position: 'absolute',
    right: 28,
    top: 44,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-12deg' }],
    ...shadow.raised,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    gap: 14,
  },
  calendarCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 12,
    ...shadow.card,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  monthTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  monthArrows: {
    flexDirection: 'row',
    gap: 8,
  },
  arrowButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekHeaderRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekHeaderCell: {
    width: '14.285%',
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekHeaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.285%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 已学习日期的蓝色渐变底:相邻两天相连时首尾圆角合并 */
  dayBar: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 0,
    right: 0,
    borderRadius: 16,
  },
  /** 部分完成:降低透明度,与完整完成区分 */
  dayBarPartial: {
    opacity: 0.55,
  },
  barMergeLeft: {
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  barMergeRight: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
  },
  dayInner: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 今天:独立圆球,不和前后打卡带相连 */
  todayBall: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBallEmpty: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  dayTextOutside: {
    color: colors.textMuted,
  },
  dayTextStrong: {
    fontWeight: '700',
  },
  /** 断电日:电池轮廓,黑色边框 */
  batteryWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  batteryCap: {
    width: 9,
    height: 4,
    backgroundColor: '#111827',
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    marginBottom: -1,
  },
  batteryBody: {
    width: 30,
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  protectCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    overflow: 'hidden',
    ...shadow.card,
  },
  protectTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
  },
  protectIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#E7F1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  protectText: {
    flex: 1,
    gap: 4,
  },
  protectTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  protectTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  protectBadge: {
    height: 20,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  protectBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  protectDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  protectFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#E7F1FF',
  },
  protectFooterLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  /** 保护卡槽位:实心=当前持有,空心=空缺 */
  slots: {
    flexDirection: 'row',
    gap: 6,
  },
  slot: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFilled: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pressed: {
    opacity: 0.6,
  },
});
