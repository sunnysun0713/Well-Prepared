import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { dateKeyOf, dayIndex } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { demoShowTodayStates } from './demo';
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

/** 日历电池轮廓的金色(参考设计稿) */
const BATTERY_GOLD = '#F9E373';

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
                  const partial = info.studied && !info.completed;
                  return (
                    <View key={info.key} style={styles.cell}>
                      {barDay ? (
                        <View
                          style={[
                            styles.dayBar,
                            partial ? styles.dayBarPartial : styles.dayBarDone,
                            leftConnected && styles.barMergeLeft,
                            rightConnected && styles.barMergeRight,
                          ]}
                        />
                      ) : null}

                      {/* 断电(被保护)的一天:镂空电池轮廓压在同色打卡带上 */}
                      {protectedDay ? (
                        <View style={styles.batteryWrap}>
                          <View style={styles.batteryCap} />
                          <View style={styles.batteryBody}>
                            <Text style={[styles.dayText, styles.dayTextDone]}>
                              {info.day}
                            </Text>
                          </View>
                        </View>
                      ) : info.isToday ? (
                        <View
                          style={[
                            styles.todayBall,
                            info.studied
                              ? info.completed
                                ? styles.todayBallDone
                                : styles.todayBallPartial
                              : styles.todayBallEmpty,
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayText,
                              styles.dayTextStrong,
                              info.studied &&
                                (info.completed
                                  ? styles.dayTextDone
                                  : styles.dayTextPartial),
                            ]}
                          >
                            {info.day}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.dayInner}>
                          <Text
                            style={[
                              styles.dayText,
                              outside && styles.dayTextOutside,
                              info.studied && styles.dayTextStrong,
                              info.studied &&
                                (info.completed
                                  ? styles.dayTextDone
                                  : styles.dayTextPartial),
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

            {/* 测试预览(?demo=today):把「今天」的三种状态排在一起,正常使用不显示 */}
            {demoShowTodayStates() ? (
              <View style={styles.previewCard}>
                <View style={styles.previewHeader}>
                  <Text style={styles.previewTitle}>今日显示预览</Text>
                  <View style={styles.previewTag}>
                    <Text style={styles.previewTagText}>仅测试</Text>
                  </View>
                </View>
                <View style={styles.previewRow}>
                  <View style={styles.previewItem}>
                    <View style={[styles.todayBall, styles.todayBallDone]}>
                      <Text
                        style={[styles.dayText, styles.dayTextStrong, styles.dayTextDone]}
                      >
                        {today.getDate()}
                      </Text>
                    </View>
                    <Text style={styles.previewLabel}>已完成</Text>
                  </View>
                  <View style={styles.previewItem}>
                    <View style={[styles.todayBall, styles.todayBallPartial]}>
                      <Text
                        style={[
                          styles.dayText,
                          styles.dayTextStrong,
                          styles.dayTextPartial,
                        ]}
                      >
                        {today.getDate()}
                      </Text>
                    </View>
                    <Text style={styles.previewLabel}>部分完成</Text>
                  </View>
                  <View style={styles.previewItem}>
                    <View style={[styles.todayBall, styles.todayBallEmpty]}>
                      <Text style={[styles.dayText, styles.dayTextStrong]}>
                        {today.getDate()}
                      </Text>
                    </View>
                    <Text style={styles.previewLabel}>未开始</Text>
                  </View>
                </View>
                <Text style={styles.previewHint}>
                  今天始终是独立圆球,不并入打卡带;即使被保护卡覆盖也不显示电池。
                </Text>
              </View>
            ) : null}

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
  /** 已学习日期的统一色块:相邻两天相连时首尾圆角合并 */
  dayBar: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 0,
    right: 0,
    borderRadius: 16,
  },
  dayBarDone: {
    backgroundColor: colors.primary,
  },
  /** 部分完成用浅一档的底色 */
  dayBarPartial: {
    backgroundColor: colors.primaryBorder,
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
  todayBallDone: {
    backgroundColor: colors.primary,
  },
  todayBallPartial: {
    backgroundColor: colors.primaryBorder,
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
  dayTextDone: {
    color: colors.onPrimary,
    fontWeight: '700',
  },
  dayTextPartial: {
    color: colors.primary,
    fontWeight: '700',
  },
  /** 断电日:金色电池,粗边框 + 实心电池头,内部透出打卡带颜色 */
  batteryWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -2 }],
  },
  batteryCap: {
    width: 12,
    height: 6,
    backgroundColor: BATTERY_GOLD,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    marginBottom: -2,
  },
  batteryBody: {
    width: 28,
    height: 36,
    borderRadius: 8,
    borderWidth: 2.5,
    borderColor: BATTERY_GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 测试预览卡:今天三种状态并排展示(仅 ?demo=today) */
  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    ...shadow.card,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  previewTag: {
    height: 20,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.warningText,
  },
  previewRow: {
    flexDirection: 'row',
  },
  previewItem: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  previewLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  previewHint: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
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
