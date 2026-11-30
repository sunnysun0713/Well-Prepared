import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAiSettings } from '@/ai/settings';
import { DatePickerModal } from '@/components/DatePickerModal';
import { sourceImageDataUri } from '@/data/task-sources';
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { buildLocalPlan, generatePlanWithAi, type PlanRequest } from './ai-plan';
import {
  formatDate,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  weekdayText,
} from './plan';
import type { MemoryMode, RegularPlan } from './types';

interface Props {
  visible: boolean;
  /** 传入已有计划时为「重新设置计划」,保留原打卡记录;不传为新建 */
  plan?: RegularPlan | null;
  onClose: () => void;
  onCreate: (plan: RegularPlan) => void;
}

const MAX_IMAGES = 6;

/** 四步向导:起始 → 学习范围 → 记忆模式 → 生成 */
const STEPS = ['起始', '学习范围', '记忆模式', '生成'] as const;

const MEMORY_MODES: {
  key: MemoryMode;
  label: string;
  desc: string;
  placeholder: string;
}[] = [
  {
    key: 'multi_round',
    label: '多轮复习',
    desc: '把学习内容分几轮完整过一遍',
    placeholder: '给 AI 的额外规划要求(如:每天先学新课再做 2 组错题,周末只复习不新学)',
  },
  {
    key: 'ebbinghaus',
    label: '艾宾浩斯记忆曲线',
    desc: '按第 1/2/4/7/15 天周期滚动抗遗忘',
    placeholder: '给 AI 的额外规划要求(如:每组 50 词,新学与滚动复习比例按 1:3 安排)',
  },
];

/** 生成页的摘要行 */
function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

/**
 * 新建 / 重新设置规律计划(四步向导):
 * 1. 起始(图片 + 起始日期/计划天数/每周几 + 时间安排额外要求)
 * 2. 学习范围(图片 + 范围描述)
 * 3. 记忆模式(多轮复习 / 艾宾浩斯记忆曲线,各自带额外规划备注)
 * 4. 生成(摘要确认后由 AI 规划)
 */
export function CreatePlanModal({ visible, plan, onClose, onCreate }: Props) {
  const { settings } = useAiSettings();
  const [prevKey, setPrevKey] = useState('');
  const [step, setStep] = useState(0);
  const [startDateKey, setStartDateKey] = useState(dateKeyOf(new Date()));
  const [durationText, setDurationText] = useState('30');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [timeImages, setTimeImages] = useState<string[]>([]);
  const [pickingTimeImg, setPickingTimeImg] = useState(false);
  // 时间安排的额外要求:告诉 AI 怎么分配每天的任务量
  const [timeNote, setTimeNote] = useState('');

  const [goal, setGoal] = useState('');
  const [scopeImages, setScopeImages] = useState<string[]>([]);
  const [pickingScopeImg, setPickingScopeImg] = useState(false);

  const [memoryMode, setMemoryMode] = useState<MemoryMode>('multi_round');
  const [memoryNotes, setMemoryNotes] = useState<Record<MemoryMode, string>>({
    multi_round: '',
    ebbinghaus: '',
  });
  // 多轮复习的轮数:计划天数 ÷ 轮数 = 每轮天数(30 天 2 轮 = 每轮 15 天)
  const [roundsText, setRoundsText] = useState('2');

  // 当前聚焦的输入框:黑框加在整块输入框上,而不是内部文本区
  const [focused, setFocused] = useState<string | null>(null);

  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bodyRef = useRef<ScrollViewInstance | null>(null);

  const openKey = visible ? (plan?.id ?? '__create__') : '';
  if (openKey !== prevKey) {
    setPrevKey(openKey);
    if (visible) {
      setStep(0);
      if (plan) {
        setStartDateKey(plan.startDateKey);
        setDurationText(String(plan.durationDays));
        setWeekdays(plan.weekdays.length > 0 ? [...plan.weekdays] : [1, 2, 3, 4, 5, 6, 0]);
        setTimeImages(plan.timeImages ? [...plan.timeImages] : []);
        setTimeNote(plan.timeNote ?? '');
        setGoal(plan.title);
        setScopeImages(plan.scopeImages ? [...plan.scopeImages] : []);
        setMemoryMode(plan.memoryMode ?? 'multi_round');
        setMemoryNotes({
          multi_round: plan.memoryNotes?.multi_round ?? '',
          ebbinghaus: plan.memoryNotes?.ebbinghaus ?? '',
        });
        setRoundsText(plan.memoryRounds != null ? String(plan.memoryRounds) : '2');
      } else {
        setStartDateKey(dateKeyOf(new Date()));
        setDurationText('30');
        setWeekdays([1, 2, 3, 4, 5, 6, 0]);
        setTimeImages([]);
        setTimeNote('');
        setGoal('');
        setScopeImages([]);
        setMemoryMode('multi_round');
        setMemoryNotes({ multi_round: '', ebbinghaus: '' });
        setRoundsText('2');
      }
      setFocused(null);
      setPickingTimeImg(false);
      setPickingScopeImg(false);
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

  /** 切换步骤并回到内容顶部 */
  const goStep = (next: number) => {
    if (generating) return;
    setError('');
    setFocused(null);
    setStep(next);
    setTimeout(() => bodyRef.current?.scrollTo({ y: 0, animated: false }), 0);
  };

  const toggleWeekday = (day: number) => {
    setWeekdays((prev) => {
      if (prev.includes(day)) {
        return prev.length === 1 ? prev : prev.filter((d) => d !== day);
      }
      return [...prev, day];
    });
  };

  /** 从相册选择图片并压缩为 data URI */
  const pickImages = async (target: 'time' | 'scope') => {
    const busy = target === 'time' ? pickingTimeImg : pickingScopeImg;
    const current = target === 'time' ? timeImages : scopeImages;
    if (busy || generating) return;
    if (current.length >= MAX_IMAGES) {
      setError(`最多添加 ${MAX_IMAGES} 张图片`);
      return;
    }
    setError('');
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsMultipleSelection: true,
      selectionLimit: MAX_IMAGES - current.length,
    });
    if (picked.canceled || picked.assets.length === 0) return;
    if (target === 'time') setPickingTimeImg(true);
    else setPickingScopeImg(true);
    try {
      const added: string[] = [];
      for (const asset of picked.assets) {
        const uri = await sourceImageDataUri(asset.uri);
        if (uri) added.push(uri);
      }
      if (added.length === 0) {
        setError('图片读取失败,请换一张试试');
        return;
      }
      if (target === 'time') {
        setTimeImages((prev) => [...prev, ...added].slice(0, MAX_IMAGES));
      } else {
        setScopeImages((prev) => [...prev, ...added].slice(0, MAX_IMAGES));
      }
    } finally {
      if (target === 'time') setPickingTimeImg(false);
      else setPickingScopeImg(false);
    }
  };

  const removeImage = (target: 'time' | 'scope', index: number) => {
    if (target === 'time') {
      setTimeImages((prev) => prev.filter((_, i) => i !== index));
    } else {
      setScopeImages((prev) => prev.filter((_, i) => i !== index));
    }
  };

  /** 校验计划天数,返回天数;非法时提示并返回 null */
  const parseDuration = (): number | null => {
    const days = Number.parseInt(durationText, 10);
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      setError('计划天数请填写 1–365 之间的整数');
      return null;
    }
    return days;
  };

  /** 各步的校验:通过才允许进入下一步 */
  const validateStep = (index: number): boolean => {
    setError('');
    if (index === 0) return parseDuration() != null;
    if (index === 1) {
      if (!goal.trim() && scopeImages.length === 0) {
        setError('请填写学习范围,或上传学习范围图片');
        return false;
      }
    }
    return true;
  };

  const nextStep = () => {
    if (!validateStep(step)) return;
    goStep(Math.min(step + 1, STEPS.length - 1));
  };

  const prevStep = () => {
    if (step === 0) {
      close();
      return;
    }
    goStep(step - 1);
  };

  const buildRequest = (): PlanRequest | null => {
    const days = parseDuration();
    if (days == null) return null;
    const trimmedGoal = goal.trim();
    if (!trimmedGoal && scopeImages.length === 0) {
      setError('请填写学习范围或上传学习范围图片');
      return null;
    }
    // 多轮复习:轮数决定每轮天数(计划天数 ÷ 轮数)
    let rounds: number | undefined;
    if (memoryMode === 'multi_round') {
      rounds = Number.parseInt(roundsText, 10);
      if (!Number.isFinite(rounds) || rounds < 1 || rounds > 20) {
        setError('复习轮数请填写 1–20 之间的整数');
        return null;
      }
    }
    return {
      goal: trimmedGoal,
      startDateKey,
      durationDays: days,
      weekdays,
      timeImages: timeImages.length > 0 ? timeImages : undefined,
      timeNote: timeNote.trim() || undefined,
      scopeImages: scopeImages.length > 0 ? scopeImages : undefined,
      memoryMode,
      memoryRounds: rounds,
      memoryNotes: {
        multi_round: memoryNotes.multi_round.trim(),
        ebbinghaus: memoryNotes.ebbinghaus.trim(),
      },
    };
  };

  const applyCreatedOrUpdated = (generated: RegularPlan) => {
    if (plan) {
      onCreate({
        ...plan,
        title: generated.title,
        summary: generated.summary,
        startDateKey: generated.startDateKey,
        durationDays: generated.durationDays,
        weekdays: generated.weekdays,
        unitLabel: generated.unitLabel,
        dailyTip: generated.dailyTip,
        memoryMode: generated.memoryMode,
        memoryRounds: generated.memoryRounds,
        memoryNotes: generated.memoryNotes,
        timeImages: generated.timeImages,
        timeNote: generated.timeNote,
        scopeImages: generated.scopeImages,
        groups: generated.groups,
        dayTargets: generated.dayTargets,
      });
    } else {
      onCreate(generated);
    }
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
      setError('当前 AI 服务未填 API Key,请到右上角设置填写;也可以先用本地示例计划');
      return;
    }
    setError('');
    setFocused(null);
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
      applyCreatedOrUpdated(generated);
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
    applyCreatedOrUpdated(buildLocalPlan(request));
  };

  // 生成页摘要(仅展示,不触发校验)
  const daysNum = Number.parseInt(durationText, 10);
  const summaryEndText =
    Number.isFinite(daysNum) && daysNum > 0
      ? formatDate(new Date(new Date(startDate).setDate(startDate.getDate() + daysNum - 1)))
      : '—';
  const summaryScope = goal.trim()
    ? goal.trim()
    : scopeImages.length > 0
      ? `已上传 ${scopeImages.length} 张范围图片`
      : '—';
  const summaryTimeNote = timeNote.trim();
  // 多轮复习:轮数决定每轮天数(计划天数 ÷ 轮数)
  const roundsNum = Number.parseInt(roundsText, 10);
  const perRoundDays =
    Number.isFinite(daysNum) && daysNum > 0 && Number.isFinite(roundsNum) && roundsNum > 0
      ? Math.max(1, Math.ceil(daysNum / roundsNum))
      : null;
  const summaryMode =
    memoryMode === 'multi_round'
      ? `多轮复习 · ${Number.isFinite(roundsNum) && roundsNum > 0 ? roundsNum : '—'} 轮${
          perRoundDays != null ? `(每轮约 ${perRoundDays} 天)` : ''
        }`
      : MEMORY_MODES.find((m) => m.key === memoryMode)?.label ?? '';
  const summaryNote = memoryNotes[memoryMode].trim();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <View style={styles.headerText}>
                <Text style={styles.title}>{plan ? '设置规律计划' : '新建规律计划'}</Text>
                <Text style={styles.subtitle}>
                  第 {step + 1} 步 / 共 {STEPS.length} 步 · {STEPS[step]}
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
              ref={bodyRef}
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* ========== 第 1 步:时间 ========== */}
              {step === 0 ? (
                <View style={styles.stepBody}>
                  <View style={styles.stepHeaderRow}>
                    <View style={styles.stepHeaderText}>
                      <Text style={styles.stepTitle}>起始与学习日</Text>
                      <Text style={styles.stepHint}>
                        每周学习日是硬性要求;上传课表/作息图后,AI 会按图片分配每天任务(有的天多、有的天少)
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void pickImages('time')}
                      disabled={generating || pickingTimeImg}
                      accessibilityRole="button"
                      accessibilityLabel="上传时间图片"
                      style={({ pressed }) => [styles.uploadChip, pressed && styles.pressed]}
                    >
                      {pickingTimeImg ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <Ionicons name="image-outline" size={14} color={colors.primary} />
                      )}
                      <Text style={styles.uploadChipText}>
                        {timeImages.length > 0 ? `图片(${timeImages.length})` : '上传'}
                      </Text>
                    </Pressable>
                  </View>

                  {timeImages.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.thumbRow}
                    >
                      {timeImages.map((uri, idx) => (
                        <View key={`time-img-${idx}`} style={styles.thumbWrap}>
                          <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" />
                          <Pressable
                            onPress={() => removeImage('time', idx)}
                            hitSlop={4}
                            accessibilityRole="button"
                            accessibilityLabel="移除时间图片"
                            style={styles.thumbRemove}
                          >
                            <Ionicons name="close" size={12} color="#FFFFFF" />
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  ) : null}

                  <View style={styles.twoCol}>
                    <View style={styles.col}>
                      <Text style={styles.label}>起始日期</Text>
                      <Pressable
                        onPress={() => setDateOpen(true)}
                        disabled={generating}
                        accessibilityRole="button"
                        accessibilityLabel={`选择起始日期,当前 ${formatDate(startDate)}`}
                        style={({ pressed }) => [
                          styles.input,
                          styles.dateButton,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Ionicons name="calendar-outline" size={15} color={colors.primary} />
                        <Text style={styles.dateText}>{formatDate(startDate)}</Text>
                      </Pressable>
                    </View>
                    <View style={styles.col}>
                      <Text style={styles.label}>计划天数</Text>
                      <View
                        style={[
                          styles.input,
                          styles.numberRow,
                          focused === 'duration' && styles.inputFocused,
                        ]}
                      >
                        <TextInput
                          value={durationText}
                          onChangeText={setDurationText}
                          onFocus={() => setFocused('duration')}
                          onBlur={() => setFocused(null)}
                          style={[styles.numberInput, styles.fieldInput]}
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
                          <Text
                            style={[styles.weekChipText, active && styles.weekChipTextActive]}
                          >
                            {WEEKDAY_LABELS[day]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>额外要求(选填)</Text>
                  <TextInput
                    value={timeNote}
                    onChangeText={setTimeNote}
                    onFocus={() => setFocused('time-note')}
                    onBlur={() => setFocused(null)}
                    style={[
                      styles.input,
                      styles.timeNoteInput,
                      styles.fieldInput,
                      focused === 'time-note' && styles.inputFocused,
                    ]}
                    placeholder="告诉 AI 怎么分配时间(如:周三周四很忙少安排,周末可以多学一些)"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    textAlignVertical="top"
                    maxLength={200}
                    editable={!generating}
                    accessibilityLabel="时间安排额外要求"
                  />
                </View>
              ) : null}

              {/* ========== 第 2 步:学习范围 ========== */}
              {step === 1 ? (
                <View style={styles.stepBody}>
                  <View style={styles.stepHeaderRow}>
                    <View style={styles.stepHeaderText}>
                      <Text style={styles.stepTitle}>要学什么</Text>
                      <Text style={styles.stepHint}>
                        上传教材目录、大纲或题库图片,也可以直接文字描述
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void pickImages('scope')}
                      disabled={generating || pickingScopeImg}
                      accessibilityRole="button"
                      accessibilityLabel="上传学习范围图片"
                      style={({ pressed }) => [styles.uploadChip, pressed && styles.pressed]}
                    >
                      {pickingScopeImg ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <Ionicons name="image-outline" size={14} color={colors.primary} />
                      )}
                      <Text style={styles.uploadChipText}>
                        {scopeImages.length > 0 ? `图片(${scopeImages.length})` : '上传'}
                      </Text>
                    </Pressable>
                  </View>

                  {scopeImages.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.thumbRow}
                    >
                      {scopeImages.map((uri, idx) => (
                        <View key={`scope-img-${idx}`} style={styles.thumbWrap}>
                          <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" />
                          <Pressable
                            onPress={() => removeImage('scope', idx)}
                            hitSlop={4}
                            accessibilityRole="button"
                            accessibilityLabel="移除学习范围图片"
                            style={styles.thumbRemove}
                          >
                            <Ionicons name="close" size={12} color="#FFFFFF" />
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  ) : null}

                  <TextInput
                    value={goal}
                    onChangeText={(v) => {
                      setGoal(v);
                      if (error) setError('');
                    }}
                    onFocus={() => setFocused('goal')}
                    onBlur={() => setFocused(null)}
                    style={[
                      styles.input,
                      styles.goalInput,
                      styles.fieldInput,
                      focused === 'goal' && styles.inputFocused,
                    ]}
                    placeholder="如:英语六级核心 3000 词 + 10 套真题;上传了范围图片时可以不填"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    textAlignVertical="top"
                    maxLength={200}
                    editable={!generating}
                    accessibilityLabel="学习范围或目标"
                  />
                </View>
              ) : null}

              {/* ========== 第 3 步:记忆模式 ========== */}
              {step === 2 ? (
                <View style={styles.stepBody}>
                  <View style={styles.stepHeaderText}>
                    <Text style={styles.stepTitle}>怎么记</Text>
                    <Text style={styles.stepHint}>选择复习节奏,每种模式都可以补充额外规划要求</Text>
                  </View>

                  <View style={styles.modeCards}>
                    {MEMORY_MODES.map((item) => {
                      const active = memoryMode === item.key;
                      const noteKey = `note-${item.key}`;
                      return (
                        <View
                          key={item.key}
                          style={[styles.modeCard, active && styles.modeCardActive]}
                        >
                          <Pressable
                            onPress={() => setMemoryMode(item.key)}
                            disabled={generating}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: active }}
                            style={styles.modeTopRow}
                          >
                            <Ionicons
                              name={active ? 'radio-button-on' : 'radio-button-off'}
                              size={18}
                              color={active ? colors.primary : colors.textMuted}
                            />
                            <View style={styles.modeTitleCol}>
                              <Text style={[styles.modeLabel, active && styles.modeLabelActive]}>
                                {item.label}
                              </Text>
                              <Text style={styles.modeDesc}>{item.desc}</Text>
                            </View>
                          </Pressable>

                          {active ? (
                            <View style={styles.modeNoteWrap}>
                              {item.key === 'multi_round' ? (
                                <>
                                  <View style={styles.roundsRow}>
                                    <Text style={styles.modeNoteLabel}>复习轮数</Text>
                                    <View
                                      style={[
                                        styles.input,
                                        styles.roundsBox,
                                        focused === 'rounds' && styles.inputFocused,
                                      ]}
                                    >
                                      <TextInput
                                        value={roundsText}
                                        onChangeText={setRoundsText}
                                        onFocus={() => setFocused('rounds')}
                                        onBlur={() => setFocused(null)}
                                        style={[styles.numberInput, styles.fieldInput]}
                                        keyboardType="numeric"
                                        maxLength={2}
                                        editable={!generating}
                                        accessibilityLabel="复习轮数"
                                      />
                                      <Text style={styles.unitText}>轮</Text>
                                    </View>
                                    <Text style={styles.roundsHint}>
                                      {perRoundDays != null
                                        ? `每轮约 ${perRoundDays} 天学一遍`
                                        : '计划天数 ÷ 轮数 = 每轮天数'}
                                    </Text>
                                  </View>
                                  <Text style={styles.roundsExample}>
                                    例:计划 30 天复习 2 轮,就是 15 天把内容学一遍,再循环一轮
                                  </Text>
                                </>
                              ) : null}
                              <Text style={styles.modeNoteLabel}>额外要求 · 告诉 AI 怎么规划</Text>
                              <TextInput
                                value={memoryNotes[item.key]}
                                onChangeText={(v) =>
                                  setMemoryNotes((prev) => ({ ...prev, [item.key]: v }))
                                }
                                onFocus={() => setFocused(noteKey)}
                                onBlur={() => setFocused(null)}
                                style={[
                                  styles.input,
                                  styles.modeNoteInput,
                                  styles.fieldInput,
                                  focused === noteKey && styles.inputFocused,
                                ]}
                                placeholder={item.placeholder}
                                placeholderTextColor={colors.textMuted}
                                multiline
                                textAlignVertical="top"
                                maxLength={200}
                                editable={!generating}
                                accessibilityLabel={`${item.label}额外规划要求`}
                              />
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* ========== 第 4 步:生成 ========== */}
              {step === 3 ? (
                <View style={styles.stepBody}>
                  <View style={styles.stepHeaderText}>
                    <Text style={styles.stepTitle}>确认并生成</Text>
                    <Text style={styles.stepHint}>检查下面的信息,确认后让 AI 排好每天的任务与进度</Text>
                  </View>

                  <View style={styles.summaryCard}>
                    <SummaryRow
                      label="周期"
                      value={`${formatDate(startDate)} → ${summaryEndText}`}
                    />
                    <SummaryRow label="学习日" value={weekdayText(weekdays)} />
                    {summaryTimeNote ? (
                      <SummaryRow label="时间要求" value={summaryTimeNote} />
                    ) : null}
                    <SummaryRow label="学习范围" value={summaryScope} />
                    {timeImages.length > 0 ? (
                      <SummaryRow label="时间图片" value={`${timeImages.length} 张`} />
                    ) : null}
                    <SummaryRow label="记忆模式" value={summaryMode} />
                    {summaryNote ? <SummaryRow label="额外要求" value={summaryNote} /> : null}
                  </View>

                  <Pressable
                    onPress={useLocal}
                    disabled={generating}
                    accessibilityRole="button"
                    accessibilityLabel="用本地示例计划"
                    style={({ pressed }) => [styles.localLink, pressed && styles.pressed]}
                  >
                    <Text style={styles.localText}>没有 Key?按当前设置一键生成本地计划</Text>
                  </Pressable>
                </View>
              ) : null}
            </ScrollView>

            {error ? (
              <View style={styles.errorRow}>
                <Ionicons name="alert-circle-outline" size={14} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* 底部导航:上一步 / 下一步 / AI 帮助规划 */}
            <View style={styles.footer}>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.cancelButton,
                  pressed && styles.pressed,
                ]}
                onPress={prevStep}
                disabled={generating}
                accessibilityRole="button"
                accessibilityLabel={step === 0 ? '取消' : '上一步'}
              >
                {step > 0 ? (
                  <Ionicons name="chevron-back" size={16} color={colors.textSecondary} />
                ) : null}
                <Text style={styles.cancelText}>{step === 0 ? '取消' : '上一步'}</Text>
              </Pressable>

              {step < STEPS.length - 1 ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.confirmButton,
                    pressed && styles.pressed,
                  ]}
                  onPress={nextStep}
                  accessibilityRole="button"
                  accessibilityLabel="下一步"
                >
                  <Text style={styles.confirmText}>下一步</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.onPrimary} />
                </Pressable>
              ) : (
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.confirmButton,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => void runAi()}
                  accessibilityRole="button"
                  accessibilityLabel={generating ? '取消制定计划' : 'AI 帮助规划'}
                  accessibilityState={{ busy: generating }}
                >
                  {generating ? (
                    <>
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                      <Text style={styles.confirmText}>取消规划</Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={16} color={colors.onPrimary} />
                      <Text style={styles.confirmText}>AI 帮助规划</Text>
                    </>
                  )}
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      <DatePickerModal
        visible={dateOpen}
        subtitle="选择起始日期"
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
    padding: 14,
  },
  card: {
    width: '100%',
    maxWidth: 410,
    maxHeight: '92%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 10,
    ...shadow.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 8,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  closeX: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    paddingBottom: 4,
  },
  stepBody: {
    gap: 8,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  stepHeaderText: {
    flex: 1,
    gap: 2,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  stepHint: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  uploadChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  uploadChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  thumbWrap: {
    width: 60,
    height: 60,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbRemove: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    fontSize: 13,
    color: colors.text,
  },
  /** 聚焦时黑框加在整块输入框上(与任务设置弹窗一致) */
  inputFocused: {
    borderWidth: 2,
    borderColor: '#101010',
  },
  /** 去掉浏览器自带的输入框焦点轮廓,避免内部出现错位的黑框 */
  fieldInput: {
    outlineStyle: 'solid',
    outlineWidth: 0,
    outlineColor: 'transparent',
  },
  goalInput: {
    height: 110,
    paddingTop: 8,
    paddingBottom: 8,
    lineHeight: 19,
  },
  timeNoteInput: {
    height: 64,
    paddingTop: 8,
    paddingBottom: 8,
    lineHeight: 18,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  col: {
    flex: 1,
    gap: 4,
  },
  dateButton: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 13,
    color: colors.text,
  },
  numberRow: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 0,
  },
  numberInput: {
    flex: 1,
    minWidth: 0,
    height: 36,
    padding: 0,
    fontSize: 13,
    color: colors.text,
  },
  unitText: {
    flexShrink: 0,
    fontSize: 12,
    color: colors.textMuted,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 5,
  },
  weekChip: {
    flex: 1,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  weekChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  weekChipTextActive: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  modeCards: {
    gap: 8,
  },
  modeCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    padding: 10,
    gap: 8,
  },
  modeCardActive: {
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  modeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeTitleCol: {
    flex: 1,
    gap: 1,
  },
  modeLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  modeLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  modeDesc: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  modeNoteWrap: {
    gap: 4,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.primaryBorder,
  },
  /** 多轮复习:复习轮数一行 */
  roundsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roundsBox: {
    width: 74,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 0,
    backgroundColor: colors.surface,
  },
  roundsHint: {
    flex: 1,
    fontSize: 11,
    color: colors.textSecondary,
  },
  roundsExample: {
    fontSize: 10,
    lineHeight: 15,
    color: colors.textMuted,
  },
  modeNoteLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  modeNoteInput: {
    height: 58,
    paddingTop: 7,
    paddingBottom: 7,
    lineHeight: 18,
    backgroundColor: colors.surface,
  },
  summaryCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    padding: 11,
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  summaryLabel: {
    width: 56,
    fontSize: 11,
    color: colors.textMuted,
  },
  summaryValue: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  localLink: {
    alignItems: 'center',
    paddingVertical: 2,
  },
  localText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.primary,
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
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  button: {
    flex: 1,
    height: 42,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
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
