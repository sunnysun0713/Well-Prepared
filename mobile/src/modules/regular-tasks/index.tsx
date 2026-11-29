import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AiSettingsModal } from '@/components/AiSettingsModal';
import { dateKeyOf } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { CreatePlanModal } from './create-plan-modal';
import { currentDate } from './demo';
import { PlanActionsModal } from './plan-actions-modal';
import { PlanCard } from './plan-card';
import { RenamePlanModal } from './rename-plan-modal';
import { ReplanModal, type ReplanMode } from './replan-modal';
import { isDayCompleted, isStudyDay } from './plan';
import { StatsModal } from './stats-modal';
import { useRegularPlans } from './store';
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
    updatePlan,
  } = useRegularPlans();
  const [now, setNow] = useState(() => currentDate());
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [replanMode, setReplanMode] = useState<ReplanMode | null>(null);

  // 每分钟刷新一次:跨零点后今日任务与打卡状态自动切换
  useEffect(() => {
    const timer = setInterval(() => setNow(currentDate()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const plan = plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null;
  const todayKey = dateKeyOf(now);
  const studyToday = plan ? isStudyDay(plan, now) : false;
  const todayDone = plan ? isDayCompleted(plan, todayKey) : false;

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
        onManualReset={() => {
          setActionsOpen(false);
          setReplanMode('manual');
        }}
        onAiReset={() => {
          setActionsOpen(false);
          setReplanMode('ai');
        }}
      />
      <ReplanModal
        visible={replanMode != null}
        mode={replanMode ?? 'manual'}
        plan={plan}
        onClose={() => setReplanMode(null)}
        onApply={(next) => {
          updatePlan(next);
          setReplanMode(null);
        }}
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
  pressed: {
    opacity: 0.6,
  },
});
