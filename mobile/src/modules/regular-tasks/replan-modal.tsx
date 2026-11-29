import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAiSettings } from '@/ai/settings';
import { DatePickerModal } from '@/components/DatePickerModal';
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { generatePlanWithAi, type PlanRequest } from './ai-plan';
import { formatDate, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';
import type { RegularGroup, RegularPlan } from './types';

export type ReplanMode = 'manual' | 'ai';

interface Props {
  visible: boolean;
  plan: RegularPlan | null;
  mode: ReplanMode;
  onClose: () => void;
  onApply: (plan: RegularPlan) => void;
}

/** 手动设置里的任务组草稿:数量先用字符串承接输入 */
interface GroupDraft {
  id: string;
  label: string;
  dailyText: string;
  unitsText: string;
}

const MAX_GROUPS = 4;

/** 重新设置计划:手动填写或 AI 重新规划,打卡记录沿用原计划 */
export function ReplanModal({ visible, plan, mode, onClose, onApply }: Props) {
  const { settings } = useAiSettings();
  const [prevVisible, setPrevVisible] = useState(visible);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [startDateKey, setStartDateKey] = useState(dateKeyOf(new Date()));
  const [durationText, setDurationText] = useState('30');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [minutesText, setMinutesText] = useState('');
  const [unitLabel, setUnitLabel] = useState('组');
  const [groups, setGroups] = useState<GroupDraft[]>([]);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // 打开弹窗时用当前计划填充表单(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible && plan) {
      setTitle(plan.title);
      setGoal(plan.title);
      setStartDateKey(plan.startDateKey);
      setDurationText(String(plan.durationDays));
      setWeekdays(plan.weekdays.length > 0 ? [...plan.weekdays] : [1, 2, 3, 4, 5, 6, 0]);
      setMinutesText(plan.dailyMinutes != null ? String(plan.dailyMinutes) : '');
      setUnitLabel(plan.unitLabel);
      setGroups(
        plan.groups.map((group) => ({
          id: group.id,
          label: group.label,
          dailyText: String(group.dailyAmount),
          unitsText: String(group.unitsEach),
        })),
      );
      setError('');
      setGenerating(false);
      setDateOpen(false);
    }
  }

  if (!plan) return null;

  const startDate = parseDateKey(startDateKey) ?? new Date();

  const close = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
    onClose();
  };

  const toggleWeekday = (day: number) => {
    setWeekdays((prev) => {
      if (prev.includes(day)) {
        // 至少保留一个学习日
        return prev.length === 1 ? prev : prev.filter((d) => d !== day);
      }
      return [...prev, day];
    });
  };

  const parseCommon = (): { days: number; minutes: number | null } | null => {
    const days = Number.parseInt(durationText, 10);
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      setError('计划天数请填写 1–365 之间的整数');
      return null;
    }
    const minutes = minutesText.trim() ? Number.parseInt(minutesText, 10) : null;
    if (minutes != null && (!Number.isFinite(minutes) || minutes < 1 || minutes > 720)) {
      setError('每天可用时长请填写 1–720 分钟');
      return null;
    }
    return { days, minutes };
  };

  const saveManual = () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setError('请填写计划标题');
      return;
    }
    const common = parseCommon();
    if (!common) return;
    const unit = unitLabel.trim();
    if (!unit) {
      setError('请填写进度单位');
      return;
    }
    const cleanedGroups: RegularGroup[] = [];
    for (const group of groups) {
      const label = group.label.trim();
      if (!label) {
        setError('每日任务组的名称不能为空');
        return;
      }
      const amount = Number.parseInt(group.dailyText, 10);
      if (!Number.isFinite(amount) || amount < 1 || amount > 99) {
        setError(`「${label}」每天组数请填 1–99`);
        return;
      }
      const units = Number.parseInt(group.unitsText, 10);
      if (!Number.isFinite(units) || units < 1 || units > 1_000_000) {
        setError(`「${label}」每组数量请填 1–1000000`);
        return;
      }
      cleanedGroups.push({
        id: group.id,
        label: label.slice(0, 4),
        dailyAmount: amount,
        unitsEach: units,
      });
    }
    setError('');
    onApply({
      ...plan,
      title: trimmed.slice(0, 24),
      summary: `用 ${common.days} 天完成「${trimmed.slice(0, 16)}」`,
      startDateKey,
      durationDays: common.days,
      weekdays,
      unitLabel: unit.slice(0, 4),
      dailyMinutes: common.minutes,
      groups: cleanedGroups,
    });
  };

  const buildAiRequest = (): PlanRequest | null => {
    const trimmed = goal.trim();
    if (!trimmed) {
      setError('请先填写要学习的内容或目标');
      return null;
    }
    const common = parseCommon();
    if (!common) return null;
    return {
      goal: trimmed,
      startDateKey,
      durationDays: common.days,
      weekdays,
      dailyMinutes: common.minutes,
    };
  };

  const runAi = async () => {
    if (generating) {
      abortRef.current?.abort();
      abortRef.current = null;
      setGenerating(false);
      return;
    }
    const request = buildAiRequest();
    if (!request) return;
    const apiKey = settings.apiKeys[settings.providerId] ?? '';
    if (!apiKey) {
      setError('当前 AI 服务还没有填写 API Key,请先到右上角设置中填写;也可以改用「手动设置」');
      return;
    }
    setError('');
    setGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const generated = await generatePlanWithAi(
        request,
        settings.providerId,
        settings.customModel,
        apiKey,
        controller.signal,
      );
      onApply({
        ...plan,
        title: generated.title,
        summary: generated.summary,
        startDateKey: generated.startDateKey,
        durationDays: generated.durationDays,
        weekdays: generated.weekdays,
        unitLabel: generated.unitLabel,
        dailyTip: generated.dailyTip,
        dailyMinutes: generated.dailyMinutes,
        groups: generated.groups,
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : '计划生成失败,请重试');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGenerating(false);
    }
  };

  const updateGroup = (index: number, patch: Partial<GroupDraft>) => {
    setGroups((prev) =>
      prev.map((group, i) => (i === index ? { ...group, ...patch } : group)),
    );
  };

  const addGroup = () => {
    setGroups((prev) => {
      if (prev.length >= MAX_GROUPS) return prev;
      let n = 1;
      const used = new Set(prev.map((group) => group.id));
      while (used.has(`group-${n}`)) n += 1;
      return [...prev, { id: `group-${n}`, label: '', dailyText: '1', unitsText: '1' }];
    });
  };

  const removeGroup = (index: number) => {
    setGroups((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const manual = mode === 'manual';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <View style={styles.headerText}>
                <Text style={styles.title}>重新设置计划</Text>
                <Text style={styles.subtitle}>
                  {manual
                    ? '手动调整计划内容与每日任务,已有打卡记录会保留'
                    : '填写目标和时间,AI 重新规划每日任务,已有打卡记录会保留'}
                </Text>
              </View>
              <Pressable
                onPress={close}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="关闭"
                style={({ pressed }) => [styles.closeX, pressed && styles.pressed]}
              >
                <Ionicons name="close" size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
            >
              {manual ? (
                <>
                  <Text style={styles.label}>计划标题</Text>
                  <TextInput
                    value={title}
                    onChangeText={(v) => {
                      setTitle(v);
                      if (error) setError('');
                    }}
                    style={[styles.input, styles.lineInput]}
                    placeholder="如:六级冲刺"
                    placeholderTextColor={colors.textMuted}
                    maxLength={24}
                    accessibilityLabel="计划标题"
                  />
                </>
              ) : (
                <>
                  <Text style={styles.label}>学习内容 / 目标</Text>
                  <TextInput
                    value={goal}
                    onChangeText={(v) => {
                      setGoal(v);
                      if (error) setError('');
                    }}
                    style={[styles.input, styles.goalInput]}
                    placeholder="如:备考英语六级,背完核心词汇并刷完真题"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    textAlignVertical="top"
                    maxLength={200}
                    editable={!generating}
                    accessibilityLabel="学习内容或目标"
                  />
                </>
              )}

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <Text style={styles.label}>开始日期</Text>
                  <Pressable
                    onPress={() => setDateOpen(true)}
                    disabled={generating}
                    accessibilityRole="button"
                    accessibilityLabel={`选择开始日期,当前 ${formatDate(startDate)}`}
                    style={({ pressed }) => [
                      styles.input,
                      styles.dateButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons name="calendar-outline" size={16} color={colors.primary} />
                    <Text style={styles.dateText}>{formatDate(startDate)}</Text>
                  </Pressable>
                </View>
                <View style={styles.col}>
                  <Text style={styles.label}>计划天数</Text>
                  <View style={[styles.input, styles.numberRow]}>
                    <TextInput
                      value={durationText}
                      onChangeText={setDurationText}
                      style={styles.numberInput}
                      keyboardType="numeric"
                      maxLength={3}
                      editable={!generating}
                      accessibilityLabel="计划天数"
                    />
                    <Text style={styles.unitText}>天</Text>
                  </View>
                </View>
              </View>

              <Text style={styles.label}>每周学习日</Text>
              <View style={styles.weekRow}>
                {WEEKDAY_ORDER.map((day) => {
                  const active = weekdays.includes(day);
                  return (
                    <Pressable
                      key={day}
                      onPress={() => toggleWeekday(day)}
                      disabled={generating}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`周${WEEKDAY_LABELS[day]}`}
                      style={({ pressed }) => [
                        styles.weekChip,
                        active && styles.weekChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.weekChipText, active && styles.weekChipTextActive]}>
                        {WEEKDAY_LABELS[day]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>每天可用时长(选填)</Text>
              <View style={[styles.input, styles.numberRow, styles.minutesRow]}>
                <TextInput
                  value={minutesText}
                  onChangeText={setMinutesText}
                  style={styles.numberInput}
                  placeholder="如 60"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  maxLength={3}
                  editable={!generating}
                  accessibilityLabel="每天可用时长"
                />
                <Text style={styles.unitText}>分钟</Text>
              </View>

              {manual ? (
                <>
                  <Text style={styles.label}>进度单位</Text>
                  <TextInput
                    value={unitLabel}
                    onChangeText={setUnitLabel}
                    style={[styles.input, styles.lineInput, styles.unitInput]}
                    placeholder="如:词 / 页 / 组"
                    placeholderTextColor={colors.textMuted}
                    maxLength={4}
                    accessibilityLabel="进度单位"
                  />

                  <View style={styles.groupsTitleRow}>
                    <Text style={styles.label}>每日任务组</Text>
                    <Text style={styles.groupsCount}>{groups.length}/{MAX_GROUPS}</Text>
                  </View>
                  {groups.map((group, index) => (
                    <View key={group.id} style={styles.groupCard}>
                      <View style={styles.groupTopRow}>
                        <TextInput
                          value={group.label}
                          onChangeText={(v) => updateGroup(index, { label: v })}
                          style={[styles.input, styles.lineInput, styles.groupNameInput]}
                          placeholder="名称,如 新学"
                          placeholderTextColor={colors.textMuted}
                          maxLength={4}
                          accessibilityLabel={`任务组 ${index + 1} 名称`}
                        />
                        {groups.length > 1 ? (
                          <Pressable
                            onPress={() => removeGroup(index)}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={`删除任务组 ${index + 1}`}
                            style={({ pressed }) => [
                              styles.groupRemove,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Ionicons name="close" size={16} color={colors.textMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                      <View style={styles.groupNumRow}>
                        <View style={styles.groupNumCol}>
                          <Text style={styles.miniLabel}>每天组数</Text>
                          <View style={[styles.input, styles.numberRow]}>
                            <TextInput
                              value={group.dailyText}
                              onChangeText={(v) => updateGroup(index, { dailyText: v })}
                              style={styles.numberInput}
                              keyboardType="numeric"
                              maxLength={2}
                              accessibilityLabel={`任务组 ${index + 1} 每天组数`}
                            />
                            <Text style={styles.unitText}>组</Text>
                          </View>
                        </View>
                        <View style={styles.groupNumCol}>
                          <Text style={styles.miniLabel}>每组数量</Text>
                          <View style={[styles.input, styles.numberRow]}>
                            <TextInput
                              value={group.unitsText}
                              onChangeText={(v) => updateGroup(index, { unitsText: v })}
                              style={styles.numberInput}
                              keyboardType="numeric"
                              maxLength={7}
                              accessibilityLabel={`任务组 ${index + 1} 每组数量`}
                            />
                            <Text style={styles.unitText}>{unitLabel.trim() || '单位'}</Text>
                          </View>
                        </View>
                      </View>
                    </View>
                  ))}
                  {groups.length < MAX_GROUPS ? (
                    <Pressable
                      onPress={addGroup}
                      accessibilityRole="button"
                      accessibilityLabel="添加任务组"
                      style={({ pressed }) => [styles.addGroup, pressed && styles.pressed]}
                    >
                      <Ionicons name="add" size={16} color={colors.primary} />
                      <Text style={styles.addGroupText}>添加任务组</Text>
                    </Pressable>
                  ) : null}
                  <Text style={styles.groupsHint}>
                    修改任务组不会清空已有打卡记录;新建的任务组从零开始。
                  </Text>
                </>
              ) : null}

              {error ? (
                <View style={styles.errorRow}>
                  <Ionicons name="alert-circle-outline" size={14} color={colors.danger} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.cancelButton,
                    pressed && styles.pressed,
                  ]}
                  onPress={close}
                >
                  <Text style={styles.cancelText}>取消</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.confirmButton,
                    pressed && styles.pressed,
                  ]}
                  onPress={manual ? saveManual : () => void runAi()}
                  accessibilityRole="button"
                  accessibilityLabel={
                    manual ? '保存手动设置' : generating ? '取消规划' : 'AI 重新规划'
                  }
                  accessibilityState={manual ? undefined : { busy: generating }}
                >
                  {!manual && generating ? (
                    <>
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                      <Text style={styles.confirmText}>取消规划</Text>
                    </>
                  ) : (
                    <>
                      {manual ? null : (
                        <Ionicons name="sparkles" size={16} color={colors.onPrimary} />
                      )}
                      <Text style={styles.confirmText}>
                        {manual ? '保存设置' : 'AI 重新规划'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>

      <DatePickerModal
        visible={dateOpen}
        subtitle="选择开始日期"
        initialKey={startDateKey}
        onCancel={() => setDateOpen(false)}
        onConfirm={(key) => {
          setStartDateKey(key);
          setDateOpen(false);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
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
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 12,
    ...shadow.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 8,
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  closeX: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    gap: 6,
    paddingBottom: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.text,
  },
  lineInput: {
    height: 44,
  },
  goalInput: {
    height: 88,
    paddingTop: 10,
    paddingBottom: 10,
    lineHeight: 20,
  },
  unitInput: {
    width: 170,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
  },
  dateButton: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 14,
    color: colors.text,
  },
  numberRow: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 0,
  },
  minutesRow: {
    width: 170,
  },
  numberInput: {
    flex: 1,
    minWidth: 0,
    height: 42,
    padding: 0,
    fontSize: 14,
    color: colors.text,
  },
  unitText: {
    flexShrink: 0,
    fontSize: 13,
    color: colors.textMuted,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  weekChip: {
    flex: 1,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekChipActive: {
    backgroundColor: colors.primary,
  },
  weekChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  weekChipTextActive: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  groupsTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 2,
  },
  groupsCount: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  groupCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    padding: 10,
    gap: 8,
  },
  groupTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupNameInput: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  groupRemove: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupNumRow: {
    flexDirection: 'row',
    gap: 10,
  },
  groupNumCol: {
    flex: 1,
    gap: 4,
  },
  miniLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  addGroup: {
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 2,
  },
  addGroupText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  groupsHint: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
    marginTop: 2,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    marginTop: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  button: {
    flex: 1,
    height: 44,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  cancelButton: {
    backgroundColor: colors.surfaceMuted,
  },
  confirmButton: {
    backgroundColor: colors.primary,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.6,
  },
});
