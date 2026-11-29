import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AiSettingsModal } from '@/components/AiSettingsModal';
import { dateKeyOf, dayIndex, parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { CreatePlanModal } from './create-plan-modal';
import { PlanActionsModal } from './plan-actions-modal';
import { PlanCard } from './plan-card';
import { RenamePlanModal } from './rename-plan-modal';
import {
  completedInGroup,
  formatDate,
  isDayCompleted,
  isStudyDay,
  planEndDate,
  planEndDateKey,
  streakDays,
  weekdayText,
} from './plan';
import { StatsModal } from './stats-modal';
import { useRegularPlans } from './store';
import { StreakCard } from './streak-card';
import type { RegularPlan } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** 规律任务模块:多计划切换、每日任务组打卡、连续学习与总进度 */
export function RegularTasksScreen() {
  const {
    plans,
    activePlanId,
    setActivePlanId,
    addPlan,
    deletePlan,
    renamePlan,
    incrementGroup,
    completeDay,
  } = useRegularPlans();
  const [now, setNow] = useState(() => new Date());
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);

  // 每分钟刷新一次:跨零点后今日任务与打卡状态自动切换
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const plan = plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null;
  const todayKey = dateKeyOf(now);
  const studyToday = plan ? isStudyDay(plan, now) : false;
  const todayDone = plan ? isDayCompleted(plan, todayKey) : false;
  const todayIdx = dayIndex(todayKey);
  const startIdx = plan ? dayIndex(plan.startDateKey) : null;
  const endIdx = plan ? dayIndex(planEndDateKey(plan)) : null;
  const beforeStart =
    todayIdx != null && startIdx != null ? todayIdx < startIdx : false;
  const afterEnd = todayIdx != null && endIdx != null ? todayIdx > endIdx : false;
  const startDate = plan ? parseDateKey(plan.startDateKey) : null;

  const handleCreate = (created: RegularPlan) => {
    addPlan(created);
    setCreateOpen(false);
  };

  const handleCheckIn = () => {
    if (!plan || todayDone) return;
    completeDay(plan.id, todayKey);
  };

  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        {/* 标题区:标题 + 打卡 + 设置 */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>规律任务</Text>
            <Text style={styles.subtitle}>定一个长期计划,每天进步一点点</Text>
          </View>
          {plan && studyToday ? (
            <Pressable
              onPress={handleCheckIn}
              disabled={todayDone}
              accessibilityRole="button"
              accessibilityLabel={todayDone ? '今日已打卡' : '打卡,完成今日全部要求'}
              style={({ pressed }) => [
                styles.checkInButton,
                todayDone && styles.checkInButtonDone,
                pressed && !todayDone && styles.pressed,
              ]}
            >
              <Ionicons
                name={todayDone ? 'checkmark-circle' : 'calendar-outline'}
                size={16}
                color={todayDone ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.checkInText, todayDone && styles.checkInTextDone]}>
                {todayDone ? '已打卡' : '打卡'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            onPress={() => setSettingsOpen(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="AI 与云同步设置"
          >
            <Ionicons name="settings-outline" size={19} color={colors.textSecondary} />
          </Pressable>
        </View>

        {plans.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="repeat-outline" size={30} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>还没有规律计划</Text>
            <Text style={styles.emptyHint}>
              告诉我你要学什么、每天有多少时间{'\n'}AI 会帮你排好每天的要求
            </Text>
            <Pressable
              onPress={() => setCreateOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.createButton, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={18} color={colors.onPrimary} />
              <Text style={styles.createButtonText}>新建计划</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* 计划切换:01 / 02 / + */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tabsScroll}
              contentContainerStyle={styles.tabsRow}
            >
              {plans.map((item, index) => {
                const active = plan?.id === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      // 点击未选中的标签切换计划;再次点击当前标签进入重命名
                      if (active) setRenameOpen(true);
                      else setActivePlanId(item.id);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={
                      active
                        ? `计划 ${index + 1}:${item.title},再次点击重命名`
                        : `切换到计划 ${index + 1}:${item.title}`
                    }
                    style={({ pressed }) => [
                      styles.tab,
                      active && styles.tabActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>
                      {pad(index + 1)}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => setCreateOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="新建规律计划"
                style={({ pressed }) => [styles.tabAdd, pressed && styles.pressed]}
              >
                <Ionicons name="add" size={20} color={colors.primary} />
              </Pressable>
            </ScrollView>

            {plan ? (
              <>
                <PlanCard
                  plan={plan}
                  today={now}
                  onIncrement={(groupId) => incrementGroup(plan.id, todayKey, groupId)}
                  onOpenStats={() => setStatsOpen(true)}
                  onOpenActions={() => setActionsOpen(true)}
                />

                <StreakCard plan={plan} today={now} onPress={() => setStatsOpen(true)} />

                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>今日要求</Text>
                  <Text style={styles.sectionMeta}>
                    {formatDate(now)} · 每周 {weekdayText(plan.weekdays)}
                  </Text>
                </View>

                <View style={styles.reqCard}>
                  {studyToday ? (
                    <>
                      {plan.groups.map((group) => {
                        const done = completedInGroup(plan, todayKey, group);
                        const complete = done >= group.dailyAmount;
                        return (
                          <View key={group.id} style={styles.reqRow}>
                            <View style={[styles.reqMark, complete && styles.reqMarkDone]}>
                              {complete ? (
                                <Ionicons name="checkmark" size={13} color={colors.onPrimary} />
                              ) : null}
                            </View>
                            <Text style={styles.reqLabel}>{group.label}</Text>
                            <Text style={styles.reqCount}>
                              {done}/{group.dailyAmount} 组
                            </Text>
                          </View>
                        );
                      })}
                      {plan.dailyTip ? (
                        <View style={styles.reqTipRow}>
                          <Ionicons name="bulb-outline" size={13} color={colors.warningText} />
                          <Text style={styles.reqTip}>{plan.dailyTip}</Text>
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <View style={styles.reqRow}>
                      <Ionicons
                        name={afterEnd ? 'flag-outline' : beforeStart ? 'calendar-outline' : 'moon-outline'}
                        size={16}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.reqRest}>
                        {afterEnd
                          ? `计划已于 ${
                              planEndDate(plan) ? formatDate(planEndDate(plan) as Date) : ''
                            } 结束`
                          : beforeStart
                            ? `计划将于 ${startDate ? formatDate(startDate) : plan.startDateKey} 开始`
                            : '今天休息,明天继续充电'}
                      </Text>
                    </View>
                  )}
                  <View style={styles.planMetaRow}>
                    <Text style={styles.planMeta}>
                      连续学习 {streakDays(plan, now)} 天
                      {plan.dailyMinutes != null ? ` · 每天约 ${plan.dailyMinutes} 分钟` : ''}
                    </Text>
                  </View>
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      <CreatePlanModal
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
      />
      <PlanActionsModal
        visible={actionsOpen}
        plan={plan}
        onClose={() => setActionsOpen(false)}
        onDelete={deletePlan}
      />
      <RenamePlanModal
        visible={renameOpen}
        plan={plan}
        onClose={() => setRenameOpen(false)}
        onSave={(title) => {
          if (plan) renamePlan(plan.id, title);
        }}
      />
      <StatsModal
        visible={statsOpen}
        plan={plan}
        today={now}
        onClose={() => setStatsOpen(false)}
      />
      <AiSettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  checkInButton: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    ...shadow.card,
  },
  checkInButtonDone: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryBorder,
  },
  checkInText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  checkInTextDone: {
    color: colors.primary,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsScroll: {
    flexGrow: 0,
    marginHorizontal: -16,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  tab: {
    minWidth: 58,
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  tabTextActive: {
    color: colors.primary,
  },
  tabAdd: {
    width: 46,
    height: 42,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    marginTop: 20,
    paddingVertical: 36,
    paddingHorizontal: 24,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    backgroundColor: colors.surface,
    alignItems: 'center',
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  emptyHint: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 42,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    marginTop: 8,
    ...shadow.raised,
  },
  createButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  sectionMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  reqCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
    ...shadow.card,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reqMark: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reqMarkDone: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  reqLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
  reqCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  reqTipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 2,
    paddingTop: 10,
  },
  reqTip: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  reqRest: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
  },
  planMetaRow: {
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  planMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.6,
  },
});
