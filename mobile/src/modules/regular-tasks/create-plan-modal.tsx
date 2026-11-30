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
  MAX_PROTECT_CARDS,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  weekdayText,
} from './plan';
import type { MemoryMode, RegularGroup, RegularPlan } from './types';

interface Props {
  visible: boolean;
  /** 传入已有计划时为「重新设置计划」,保留原打卡记录;不传为新建 */
  plan?: RegularPlan | null;
  onClose: () => void;
  onCreate: (plan: RegularPlan) => void;
}

/** 手动录入里的任务组草稿:数量用字符串承接输入 */
interface GroupDraft {
  id: string;
  label: string;
  dailyText: string;
  unitsText: string;
}

const MAX_GROUPS = 4;
const MAX_IMAGES = 6;

/** 四步向导:时间 → 学习范围 → 记忆模式 → 生成 */
const STEPS = ['时间', '学习范围', '记忆模式', '生成'] as const;

const MEMORY_MODES: {
  key: MemoryMode;
  label: string;
  desc: string;
  placeholder: string;
}[] = [
  {
    key: 'multi_round',
    label: '多轮复习',
    desc: '按轮次递进新学与巩固复习',
    placeholder: '给 AI 的额外规划要求(如:每天先学新课再做 2 组错题,周末只复习不新学)',
  },
  {
    key: 'ebbinghaus',
    label: '艾宾浩斯记忆曲线',
    desc: '按第 1/2/4/7/15 天周期滚动抗遗忘',
    placeholder: '给 AI 的额外规划要求(如:每组 50 词,新学与滚动复习比例按 1:3 安排)',
  },
];

function defaultGroups(): GroupDraft[] {
  return [
    { id: 'group-1', label: '新学', dailyText: '1', unitsText: '50' },
    { id: 'group-2', label: '复习', dailyText: '2', unitsText: '50' },
  ];
}

function newPlanId(): string {
  return `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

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
 * 新建 / 重新设置规律计划(四步向导,手动录入与 AI 帮助合并):
 * 1. 时间(图片 + 起始日期/计划天数/每周几/每天时长)
 * 2. 学习范围(图片 + 范围描述)
 * 3. 记忆模式(多轮复习 / 艾宾浩斯记忆曲线,各自带额外规划备注)
 * 4. 生成(摘要确认后 AI 规划、本地示例或展开手动录入每日任务组)
 */
export function CreatePlanModal({ visible, plan, onClose, onCreate }: Props) {
  const { settings } = useAiSettings();
  const [prevKey, setPrevKey] = useState('');
  const [step, setStep] = useState(0);
  const [startDateKey, setStartDateKey] = useState(dateKeyOf(new Date()));
  const [durationText, setDurationText] = useState('30');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [minutesText, setMinutesText] = useState('');
  const [timeImages, setTimeImages] = useState<string[]>([]);
  const [pickingTimeImg, setPickingTimeImg] = useState(false);

  const [goal, setGoal] = useState('');
  const [scopeImages, setScopeImages] = useState<string[]>([]);
  const [pickingScopeImg, setPickingScopeImg] = useState(false);

  const [memoryMode, setMemoryMode] = useState<MemoryMode>('multi_round');
  const [memoryNotes, setMemoryNotes] = useState<Record<MemoryMode, string>>({
    multi_round: '',
    ebbinghaus: '',
  });

  // 手动录入每日任务组(合并在第 4 步内)
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [unitLabel, setUnitLabel] = useState('词');
  const [groups, setGroups] = useState<GroupDraft[]>(defaultGroups);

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
        setMinutesText(plan.dailyMinutes != null ? String(plan.dailyMinutes) : '');
        setTimeImages(plan.timeImages ? [...plan.timeImages] : []);
        setGoal(plan.title);
        setScopeImages(plan.scopeImages ? [...plan.scopeImages] : []);
        setMemoryMode(plan.memoryMode ?? 'multi_round');
        setMemoryNotes({
          multi_round: plan.memoryNotes?.multi_round ?? '',
          ebbinghaus: plan.memoryNotes?.ebbinghaus ?? '',
        });
        setManualOpen(false);
        setManualTitle(plan.title);
        setUnitLabel(plan.unitLabel);
        setGroups(
          plan.groups.map((g) => ({
            id: g.id,
            label: g.label,
            dailyText: String(g.dailyAmount),
            unitsText: String(g.unitsEach),
          })),
        );
      } else {
        setStartDateKey(dateKeyOf(new Date()));
        setDurationText('30');
        setWeekdays([1, 2, 3, 4, 5, 6, 0]);
        setMinutesText('');
        setTimeImages([]);
        setGoal('');
        setScopeImages([]);
        setMemoryMode('multi_round');
        setMemoryNotes({ multi_round: '', ebbinghaus: '' });
        setManualOpen(false);
        setManualTitle('');
        setUnitLabel('词');
        setGroups(defaultGroups());
      }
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

  const parseTimeFields = (): { days: number; minutes: number | null } | null => {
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

  /** 各步的校验:通过才允许进入下一步 */
  const validateStep = (index: number): boolean => {
    setError('');
    if (index === 0) return parseTimeFields() != null;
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
    const time = parseTimeFields();
    if (!time) return null;
    const trimmedGoal = goal.trim();
    if (!trimmedGoal && scopeImages.length === 0) {
      setError('请填写学习范围或上传学习范围图片');
      return null;
    }
    return {
      goal: trimmedGoal,
      startDateKey,
      durationDays: time.days,
      weekdays,
      dailyMinutes: time.minutes,
      timeImages: timeImages.length > 0 ? timeImages : undefined,
      scopeImages: scopeImages.length > 0 ? scopeImages : undefined,
      memoryMode,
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
        dailyMinutes: generated.dailyMinutes,
        memoryMode: generated.memoryMode,
        memoryNotes: generated.memoryNotes,
        timeImages: generated.timeImages,
        scopeImages: generated.scopeImages,
        groups: generated.groups,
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
      setError('当前 AI 服务未填 API Key,请到右上角设置填写,或展开下方「手动录入」直接保存');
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
      applyCreatedOrUpdated(generated);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : '计划生成失败,请重试');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGenerating(false);
    }
  };

  const saveManual = () => {
    const time = parseTimeFields();
    if (!time) return;
    const titleCandidate = (manualTitle.trim() || goal.trim()).slice(0, 24);
    if (!titleCandidate) {
      setError('请填写学习范围或计划标题');
      return;
    }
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
    const extraNote = memoryNotes[memoryMode].trim();
    const basePlan: RegularPlan = {
      id: plan?.id ?? newPlanId(),
      title: titleCandidate,
      summary: `用 ${time.days} 天完成「${titleCandidate.slice(0, 16)}」`,
      startDateKey,
      durationDays: time.days,
      weekdays,
      unitLabel: unit.slice(0, 4),
      dailyTip:
        extraNote ||
        (memoryMode === 'ebbinghaus'
          ? '按艾宾浩斯记忆曲线先复习到期内容,再完成今日新学'
          : '先完成新学,再按多轮节奏复习巩固'),
      dailyMinutes: time.minutes,
      memoryMode,
      memoryNotes: {
        multi_round: memoryNotes.multi_round.trim(),
        ebbinghaus: memoryNotes.ebbinghaus.trim(),
      },
      timeImages: timeImages.length > 0 ? timeImages : undefined,
      scopeImages: scopeImages.length > 0 ? scopeImages : undefined,
      groups: cleanedGroups,
      progress: plan?.progress ?? {},
      protectCards: plan?.protectCards ?? MAX_PROTECT_CARDS,
      protectRewardStreak: plan?.protectRewardStreak ?? 0,
      protectedDays: plan?.protectedDays ?? [],
      createdAt: plan?.createdAt ?? Date.now(),
    };
    onCreate(basePlan);
  };

  const useLocal = () => {
    const request = buildRequest();
    if (!request) return;
    applyCreatedOrUpdated(buildLocalPlan(request));
  };

  const updateGroup = (index: number, patch: Partial<GroupDraft>) => {
    setGroups((prev) => prev.map((g, i) => (i === index ? { ...g, ...patch } : g)));
  };

  const addGroup = () => {
    setGroups((prev) => {
      if (prev.length >= MAX_GROUPS) return prev;
      let n = 1;
      const used = new Set(prev.map((g) => g.id));
      while (used.has(`group-${n}`)) n += 1;
      return [...prev, { id: `group-${n}`, label: '', dailyText: '1', unitsText: '50' }];
    });
  };

  const removeGroup = (index: number) => {
    setGroups((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  // 生成页摘要(仅展示,不触发校验)
  const daysNum = Number.parseInt(durationText, 10);
  const summaryEndText =
    Number.isFinite(daysNum) && daysNum > 0
      ? formatDate(new Date(new Date(startDate).setDate(startDate.getDate() + daysNum - 1)))
      : '—';
  const summaryMinutes = minutesText.trim() ? `${minutesText.trim()} 分钟` : '未设置';
  const summaryScope = goal.trim()
    ? goal.trim()
    : scopeImages.length > 0
      ? `已上传 ${scopeImages.length} 张范围图片`
      : '—';
  const summaryMode = MEMORY_MODES.find((m) => m.key === memoryMode)?.label ?? '';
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

            {/* 四步进度条:已完成步骤可点击回退 */}
            <View style={styles.stepTabs}>
              {STEPS.map((label, idx) => {
                const active = idx === step;
                const done = idx < step;
                return (
                  <Pressable
                    key={label}
                    onPress={() => {
                      if (done) goStep(idx);
                    }}
                    disabled={!done || generating}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`第 ${idx + 1} 步 ${label}`}
                    style={[styles.stepTab, active && styles.stepTabActive]}
                  >
                    <View style={[styles.stepTabNum, (active || done) && styles.stepTabNumOn]}>
                      {done ? (
                        <Ionicons name="checkmark" size={10} color={colors.onPrimary} />
                      ) : (
                        <Text style={[styles.stepTabNumText, active && styles.stepTabNumTextOn]}>
                          {idx + 1}
                        </Text>
                      )}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[styles.stepTabText, active && styles.stepTabTextOn]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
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
                      <Text style={styles.stepTitle}>每天能学的时间</Text>
                      <Text style={styles.stepHint}>
                        有课表或作息表可以上传,AI 会按空闲时间安排负荷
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
                          <Text
                            style={[styles.weekChipText, active && styles.weekChipTextActive]}
                          >
                            {WEEKDAY_LABELS[day]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.inlineMinutesRow}>
                    <Text style={styles.labelInline}>每天可用时长(选填)</Text>
                    <View style={[styles.input, styles.numberRow, styles.minutesBox]}>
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
                  </View>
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
                    style={[styles.input, styles.goalInput]}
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
                              <Text style={styles.modeNoteLabel}>额外要求 · 告诉 AI 怎么规划</Text>
                              <TextInput
                                value={memoryNotes[item.key]}
                                onChangeText={(v) =>
                                  setMemoryNotes((prev) => ({ ...prev, [item.key]: v }))
                                }
                                style={[styles.input, styles.modeNoteInput]}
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
                    <Text style={styles.stepHint}>
                      检查下面的信息,让 AI 规划,或自己录入每日任务组
                    </Text>
                  </View>

                  <View style={styles.summaryCard}>
                    <SummaryRow
                      label="周期"
                      value={`${formatDate(startDate)} → ${summaryEndText}`}
                    />
                    <SummaryRow label="学习日" value={weekdayText(weekdays)} />
                    <SummaryRow label="每天时长" value={summaryMinutes} />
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

                  {/* 手动录入每日任务组(可折叠) */}
                  <View style={styles.manualSection}>
                    <Pressable
                      onPress={() => setManualOpen((v) => !v)}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.manualToggleRow,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.manualToggleLeft}>
                        <Ionicons name="create-outline" size={16} color={colors.primary} />
                        <Text style={styles.manualToggleTitle}>手动录入每日任务组</Text>
                      </View>
                      <Ionicons
                        name={manualOpen ? 'chevron-up' : 'chevron-down'}
                        size={16}
                        color={colors.textSecondary}
                      />
                    </Pressable>

                    {manualOpen ? (
                      <View style={styles.manualBody}>
                        <View style={styles.twoCol}>
                          <View style={styles.col}>
                            <Text style={styles.label}>计划标题</Text>
                            <TextInput
                              value={manualTitle}
                              onChangeText={setManualTitle}
                              style={[styles.input, styles.lineInput]}
                              placeholder={goal.trim().slice(0, 12) || '如:六级冲刺'}
                              placeholderTextColor={colors.textMuted}
                              maxLength={24}
                              accessibilityLabel="计划标题"
                            />
                          </View>
                          <View style={styles.col}>
                            <Text style={styles.label}>进度单位</Text>
                            <TextInput
                              value={unitLabel}
                              onChangeText={setUnitLabel}
                              style={[styles.input, styles.lineInput]}
                              placeholder="如:词 / 页 / 题"
                              placeholderTextColor={colors.textMuted}
                              maxLength={4}
                              accessibilityLabel="进度单位"
                            />
                          </View>
                        </View>

                        <View style={styles.groupsTitleRow}>
                          <Text style={styles.label}>每日任务组</Text>
                          <Text style={styles.groupsCount}>
                            {groups.length}/{MAX_GROUPS}
                          </Text>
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
                                  <Text style={styles.unitText}>
                                    {unitLabel.trim() || '单位'}
                                  </Text>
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
                            style={({ pressed }) => [
                              styles.addGroup,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Ionicons name="add" size={16} color={colors.primary} />
                            <Text style={styles.addGroupText}>添加任务组</Text>
                          </Pressable>
                        ) : null}

                        <Pressable
                          onPress={saveManual}
                          disabled={generating}
                          accessibilityRole="button"
                          accessibilityLabel="保存手动录入计划"
                          style={({ pressed }) => [
                            styles.manualSaveButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={16}
                            color={colors.primary}
                          />
                          <Text style={styles.manualSaveText}>保存手动录入</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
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
  /** 四步进度条:当前步高亮,已完成步可点击回退 */
  stepTabs: {
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    marginBottom: 10,
  },
  stepTab: {
    flex: 1,
    height: 30,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  stepTabActive: {
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  stepTabNum: {
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTabNumOn: {
    backgroundColor: colors.primary,
  },
  stepTabNumText: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.textMuted,
  },
  stepTabNumTextOn: {
    color: colors.onPrimary,
  },
  stepTabText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  stepTabTextOn: {
    color: colors.primary,
    fontWeight: '700',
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
  labelInline: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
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
  lineInput: {
    height: 38,
  },
  goalInput: {
    height: 110,
    paddingTop: 8,
    paddingBottom: 8,
    lineHeight: 19,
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
  inlineMinutesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  minutesBox: {
    width: 130,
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
  manualSection: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
  manualToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  manualToggleLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  manualToggleTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  manualBody: {
    paddingHorizontal: 11,
    paddingBottom: 11,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  groupsTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 2,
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
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: 8,
    gap: 6,
  },
  groupTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  groupNameInput: {
    flex: 1,
  },
  groupRemove: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupNumRow: {
    flexDirection: 'row',
    gap: 8,
  },
  groupNumCol: {
    flex: 1,
    gap: 3,
  },
  miniLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  addGroup: {
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addGroupText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  manualSaveButton: {
    height: 38,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    marginTop: 2,
  },
  manualSaveText: {
    fontSize: 13,
    fontWeight: '600',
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
