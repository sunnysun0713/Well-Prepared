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
import { buildLocalPlan, generatePlanWithAi, type PlanRequest } from './ai-plan';
import { formatDate, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';
import type { RegularPlan } from './types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onCreate: (plan: RegularPlan) => void;
}

/** 新建规律计划:填写学习目标与时间情况,由内置 AI 制定每日任务与进度 */
export function CreatePlanModal({ visible, onClose, onCreate }: Props) {
  const { settings } = useAiSettings();
  const [prevVisible, setPrevVisible] = useState(visible);
  const [goal, setGoal] = useState('');
  const [startDateKey, setStartDateKey] = useState(dateKeyOf(new Date()));
  const [durationText, setDurationText] = useState('30');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [minutesText, setMinutesText] = useState('');
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // 打开弹窗时重置表单(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setGoal('');
      setStartDateKey(dateKeyOf(new Date()));
      setDurationText('30');
      setWeekdays([1, 2, 3, 4, 5, 6, 0]);
      setMinutesText('');
      setError('');
      setGenerating(false);
      setDateOpen(false);
    }
  }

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

  const buildRequest = (): PlanRequest | null => {
    const trimmed = goal.trim();
    if (!trimmed) {
      setError('请先填写要学习的内容或目标');
      return null;
    }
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
    return {
      goal: trimmed,
      startDateKey,
      durationDays: days,
      weekdays,
      dailyMinutes: minutes,
    };
  };

  const runAi = async () => {
    if (generating) {
      abortRef.current?.abort();
      abortRef.current = null;
      setGenerating(false);
      return;
    }
    const request = buildRequest();
    if (!request) return;
    const apiKey = settings.apiKeys[settings.providerId] ?? '';
    if (!apiKey) {
      setError('当前 AI 服务还没有填写 API Key,请先到右上角设置中填写;也可以先用本地示例计划');
      return;
    }
    setError('');
    setGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const plan = await generatePlanWithAi(
        request,
        settings.providerId,
        settings.customModel,
        apiKey,
        controller.signal,
      );
      onCreate(plan);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : '计划生成失败,请重试');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGenerating(false);
    }
  };

  const useLocal = () => {
    const request = buildRequest();
    if (!request) return;
    onCreate(buildLocalPlan(request));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <View style={styles.headerText}>
                <Text style={styles.title}>新建规律计划</Text>
                <Text style={styles.subtitle}>给出目标和时间,AI 帮你排好每天的要求</Text>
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
                  onPress={() => void runAi()}
                  accessibilityRole="button"
                  accessibilityLabel={generating ? '取消制定计划' : 'AI 制定计划'}
                  accessibilityState={{ busy: generating }}
                >
                  {generating ? (
                    <>
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                      <Text style={styles.confirmText}>取消制定</Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={16} color={colors.onPrimary} />
                      <Text style={styles.confirmText}>AI 制定计划</Text>
                    </>
                  )}
                </Pressable>
              </View>

              <Pressable
                onPress={useLocal}
                disabled={generating}
                accessibilityRole="button"
                accessibilityLabel="用本地示例计划"
                style={({ pressed }) => [styles.localLink, pressed && styles.pressed]}
              >
                <Text style={styles.localText}>没有 Key?先用本地示例计划体验</Text>
              </Pressable>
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
  goalInput: {
    height: 88,
    paddingTop: 10,
    paddingBottom: 10,
    lineHeight: 20,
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
  localLink: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  localText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.6,
  },
});
