import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type DimensionValue,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useAiSettings } from '@/ai/settings';
import { sourceImageDataUri } from '@/data/task-sources';
import { dateKeyOf, dayIndex } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { planEndDateKey, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';
import {
  buildAmountOptions,
  buildRegularPlan,
  learnedUnits,
  masteredUnits,
  nearestAmount,
  perGroupUnits,
  planConfigFromPlan,
  type PlanConfigValues,
} from './plan-config';
import { analyzeScopeWithAi, type ScopeAnalysis } from './ai-plan';
import { useRegularPlans } from './store';
import type { PlanDayContent, ReviewStrategy } from './types';

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
/** 轮数滚轮的单行高度与可见行数(3 行更紧凑) */
const ROW_HEIGHT = 68;
const VISIBLE_ROWS = 3;
/** 每日新学照片上限(与新建计划向导一致) */
const MAX_PHOTOS = 6;

/** 新建计划的默认值:用户先点顶部卡片改成自己的范围 */
const DEFAULT_CONFIG: PlanConfigValues = {
  title: '新学习计划',
  totalAmount: 300,
  unitLabel: '词',
  dailyNew: 30,
  reviewStrategy: 'dynamic',
  memoryRounds: 1,
};

/** 多轮复习可选的轮数:1 轮 = 复习 1 遍 */
const ROUND_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

type TabKey = 'new' | 'review';

/** 标题是否还是默认值:是则允许 AI 用照片内容生成更贴切的标题 */
function isDefaultTitle(value: string): boolean {
  const trimmed = value.trim();
  return !trimmed || trimmed === DEFAULT_CONFIG.title;
}

/** 照片列表是否与上次 AI 规划时一致(按引用比较,照片只在增删时整体替换) */
function sameImages(a: string[] | null, b: string[]): boolean {
  return a != null && a.length === b.length && a.every((uri, index) => uri === b[index]);
}

/** 复习策略 + 多轮复习轮数:变化后 AI 的每日新学量要重新规划 */
function reviewKeyOf(strategy: ReviewStrategy, rounds: number): string {
  return `${strategy}:${strategy === 'multi_round' ? rounds : 0}`;
}

/** AI 规划快照:内容照片 / 时间照片 / 两项一次性要求 / 复习策略 / 学习日 */
function noteKeyOf(
  contentNote: string,
  timeNote: string,
  reviewKey: string,
  weekdays: number[],
): string {
  const days = [...weekdays].sort((a, b) => a - b).join(',');
  return `${contentNote.trim()}\u0000${timeNote.trim()}\u0000${reviewKey}\u0000${days}`;
}

/** 复习策略对应的记忆模式(内容要求按模式存进 memoryNotes) */
function memoryModeOfStrategy(strategy: ReviewStrategy): 'ebbinghaus' | 'multi_round' {
  return strategy === 'dynamic' ? 'ebbinghaus' : 'multi_round';
}

/* ============================== 数量滚轮 ============================== */

interface AmountListProps {
  options: number[];
  value: number;
  unitLabel: string;
  perGroup: number;
  onChange: (value: number) => void;
  /** 数字后的单位文案,默认用 unitLabel */
  suffix?: string;
  /** 选中行的补充说明,默认「共 N 组,每组约 X」 */
  describe?: (value: number) => string;
  /** 无障碍标签前缀,默认「每日」 */
  labelPrefix?: string;
}

/**
 * 数量滚轮列表:
 * 中间一行为当前值,左侧蓝色对勾,同行显示说明;
 * 上下行为灰色候选值,滑动停稳后吸附到最近一档。
 */
function AmountList({
  options,
  value,
  unitLabel,
  perGroup,
  onChange,
  suffix,
  describe,
  labelPrefix = '每日',
}: AmountListProps) {
  const unit = suffix ?? unitLabel;
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const draggingRef = useRef(false);
  const lastOffsetRef = useRef(0);
  // 本组件自己发出的值:父组件回传同样的值时不重复滚动定位
  const lastEmittedRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);

  const indexOf = (target: number) => {
    let best = 0;
    for (let i = 1; i < options.length; i += 1) {
      if (Math.abs(options[i] - target) < Math.abs(options[best] - target)) best = i;
    }
    return best;
  };
  const activeIndex = indexOf(value);

  const clearSettleTimer = () => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  };

  const emitIndex = (index: number) => {
    const next = options[index];
    if (next == null) return;
    lastEmittedRef.current = next;
    if (next !== value) onChange(next);
  };

  const settleTo = (offsetY: number) => {
    const index = Math.max(0, Math.min(options.length - 1, Math.round(offsetY / ROW_HEIGHT)));
    const snapped = index * ROW_HEIGHT;
    lastOffsetRef.current = snapped;
    emitIndex(index);
    if (Math.abs(offsetY - snapped) > 0.5) {
      scrollRef.current?.scrollTo({ y: snapped, animated: true });
    }
  };

  // 首次挂载滚到当前值;父组件外部改值(如改总量后夹取最近档)时同步滚过去
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      const offset = activeIndex * ROW_HEIGHT;
      lastOffsetRef.current = offset;
      scrollRef.current?.scrollTo({ y: offset, animated: false });
      return;
    }
    if (lastEmittedRef.current === value) return;
    const offset = activeIndex * ROW_HEIGHT;
    lastOffsetRef.current = offset;
    scrollRef.current?.scrollTo({ y: offset, animated: false });
  }, [activeIndex, value]);

  return (
    <View style={styles.amountWindow}>
      <LinearGradient
        pointerEvents="none"
        colors={['#FFFFFF', 'rgba(255, 255, 255, 0)']}
        style={[styles.fade, styles.fadeTop]}
      />
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW_HEIGHT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: activeIndex * ROW_HEIGHT }}
        contentContainerStyle={{
          paddingVertical: ((VISIBLE_ROWS - 1) / 2) * ROW_HEIGHT,
        }}
        onScrollBeginDrag={() => {
          draggingRef.current = true;
          clearSettleTimer();
        }}
        onScroll={(e) => {
          const offsetY = e.nativeEvent.contentOffset.y;
          lastOffsetRef.current = offsetY;
          emitIndex(
            Math.max(0, Math.min(options.length - 1, Math.round(offsetY / ROW_HEIGHT))),
          );
          if (Platform.OS === 'web') {
            clearSettleTimer();
            settleTimerRef.current = setTimeout(() => {
              if (!draggingRef.current) settleTo(lastOffsetRef.current);
            }, 120);
          }
        }}
        onScrollEndDrag={() => {
          draggingRef.current = false;
        }}
        onMomentumScrollEnd={(e) => settleTo(e.nativeEvent.contentOffset.y)}
      >
        {options.map((option, index) => {
          const active = index === activeIndex;
          return (
            <Pressable
              key={option}
              onPress={() => {
                clearSettleTimer();
                scrollRef.current?.scrollTo({ y: index * ROW_HEIGHT, animated: true });
                emitIndex(index);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${labelPrefix} ${option} ${unit}`}
              style={[styles.amountRow, active && styles.amountRowActive]}
            >
              {active ? (
                <View style={styles.amountCheck}>
                  <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                </View>
              ) : null}
              <Text style={[styles.amountValue, active && styles.amountValueActive]}>
                {option}
                {unit}
              </Text>
              {active ? (
                <Text style={styles.amountSub} numberOfLines={1}>
                  {describe
                    ? describe(option)
                    : `共 ${Math.round(option / perGroup)} 组,每组约 ${perGroup}${unitLabel}`}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(255, 255, 255, 0)', '#FFFFFF']}
        style={[styles.fade, styles.fadeBottom]}
      />
    </View>
  );
}

/* ============================== 复习策略卡 ============================== */

interface ReviewCardProps {
  icon: 'pulse-outline' | 'repeat-outline';
  title: string;
  description: string;
  recommended?: boolean;
  active: boolean;
  onPress: () => void;
}

function ReviewCard({
  icon,
  title,
  description,
  recommended,
  active,
  onPress,
}: ReviewCardProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      accessibilityLabel={`${title},${description}`}
      style={({ pressed }) => [
        styles.reviewCard,
        active && styles.reviewCardActive,
        pressed && !active && styles.pressed,
      ]}
    >
      <Ionicons
        name={icon}
        size={26}
        color={active ? colors.primary : colors.textMuted}
        style={styles.reviewIcon}
      />
      <View style={styles.reviewBody}>
        <View style={styles.reviewTitleRow}>
          <Text style={[styles.reviewTitle, active && styles.reviewTitleActive]}>{title}</Text>
          {recommended ? (
            <View style={styles.recommendBadge}>
              <Text style={styles.recommendText}>推荐</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.reviewDesc}>{description}</Text>
      </View>
      <Ionicons
        name={active ? 'checkmark-circle' : 'ellipse-outline'}
        size={22}
        color={active ? colors.primary : colors.borderStrong}
      />
    </Pressable>
  );
}

/* ============================== 照片录入板块 ============================== */

interface PhotoInputSectionProps {
  title: string;
  icon: 'images-outline' | 'time-outline';
  uploadTitle: string;
  uploadSub: string;
  images: string[];
  picking: boolean;
  disabled: boolean;
  onPick: () => void;
  onRemove: (index: number) => void;
}

/** 一个照片录入板块:标题行 + 添加按钮 + 空态上传区 / 缩略图列表 */
function PhotoInputSection({
  title,
  icon,
  uploadTitle,
  uploadSub,
  images,
  picking,
  disabled,
  onPick,
  onRemove,
}: PhotoInputSectionProps) {
  return (
    <View style={styles.sectionBlock}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Pressable
          onPress={onPick}
          disabled={picking || disabled}
          accessibilityRole="button"
          accessibilityLabel={`${title}添加照片`}
          style={({ pressed }) => [styles.photoAddChip, pressed && styles.pressed]}
        >
          {picking ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name={icon} size={15} color={colors.primary} />
          )}
          <Text style={styles.photoAddText}>添加照片</Text>
        </Pressable>
      </View>

      {images.length === 0 ? (
        <Pressable
          onPress={onPick}
          disabled={picking || disabled}
          accessibilityRole="button"
          accessibilityLabel={uploadTitle}
          style={({ pressed }) => [styles.uploadZone, pressed && styles.pressed]}
        >
          <Ionicons name="camera-outline" size={28} color={colors.primary} />
          <Text style={styles.uploadTitle}>{uploadTitle}</Text>
          <Text style={styles.uploadSub}>{uploadSub}</Text>
        </Pressable>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbRow}
        >
          {images.map((uri, index) => (
            <View key={`${title}-photo-${index}`} style={styles.thumbWrap}>
              <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" />
              <Pressable
                onPress={() => onRemove(index)}
                disabled={disabled}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`移除${title}第 ${index + 1} 张照片`}
                style={styles.thumbRemove}
              >
                <Ionicons name="close" size={12} color="#FFFFFF" />
              </Pressable>
            </View>
          ))}
          {images.length < MAX_PHOTOS ? (
            <Pressable
              onPress={onPick}
              disabled={picking || disabled}
              accessibilityRole="button"
              accessibilityLabel={`${title}继续添加照片`}
              style={({ pressed }) => [styles.thumbAdd, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={22} color={colors.primary} />
              <Text style={styles.thumbAddText}>
                {images.length}/{MAX_PHOTOS}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

/* ============================== 计划信息弹窗 ============================== */

interface MetaModalProps {
  visible: boolean;
  title: string;
  onCancel: () => void;
  onSave: (title: string) => void;
}

/** 修改计划名称:顶部卡片入口 */
function PlanMetaModal({
  visible,
  title,
  onCancel,
  onSave,
}: MetaModalProps) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draftTitle, setDraftTitle] = useState(title);
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState('');

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraftTitle(title);
      setFocused(false);
      setError('');
    }
  }

  const save = () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setError('请填写计划名称');
      return;
    }
    onSave(trimmed);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
          <View style={styles.metaCard}>
            <Text style={styles.metaTitle}>计划信息</Text>

            <Text style={styles.fieldLabel}>计划名称</Text>
            <View style={[styles.fieldBox, focused && styles.fieldBoxFocused]}>
              <TextInput
                value={draftTitle}
                onChangeText={(value) => {
                  setDraftTitle(value);
                  if (error) setError('');
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={styles.fieldInput}
                placeholder="如:四级高频700词"
                placeholderTextColor={colors.textMuted}
                maxLength={16}
                autoFocus
                accessibilityLabel="计划名称"
              />
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.modalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.modalCancel,
                  pressed && styles.pressed,
                ]}
                onPress={onCancel}
              >
                <Text style={styles.modalCancelText}>取消</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.modalConfirm,
                  pressed && styles.pressed,
                ]}
                onPress={save}
                accessibilityRole="button"
                accessibilityLabel="保存计划名称"
              >
                <Text style={styles.modalConfirmText}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ============================== 重置进度确认 ============================== */

interface ResetModalProps {
  visible: boolean;
  planTitle: string;
  onCancel: () => void;
  onConfirm: () => void;
}

function ResetProgressModal({ visible, planTitle, onCancel, onConfirm }: ResetModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View style={styles.confirmCard}>
          <View style={styles.confirmIcon}>
            <Ionicons name="alert-circle-outline" size={26} color={colors.danger} />
          </View>
          <Text style={styles.confirmTitle}>重置学习进度</Text>
          <Text style={styles.confirmText}>
            将清空「{planTitle}」的已学与已掌握记录,计划配置保留。此操作不可撤销。
          </Text>
          <View style={styles.modalActions}>
            <Pressable
              style={({ pressed }) => [
                styles.modalButton,
                styles.modalCancel,
                pressed && styles.pressed,
              ]}
              onPress={onCancel}
            >
              <Text style={styles.modalCancelText}>取消</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.modalButton,
                styles.dangerButton,
                pressed && styles.pressed,
              ]}
              onPress={onConfirm}
              accessibilityRole="button"
              accessibilityLabel="确认重置学习进度"
            >
              <Text style={styles.dangerButtonText}>确认重置</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ============================== 页面 ============================== */

interface Props {
  /** 传入已有计划 id 为「修改计划」,不传为「新建计划」 */
  planId?: string;
}

/**
 * 规律计划录入页(打开新页面):
 * 顶部范围卡片(改名 / 重置进度) + 每日新学 / 每日复习两个标签。
 * 每日新学录入学习内容与时间照片(可各写一条给 AI 的要求),并选择每周
 * 学习日;保存时由 AI 识别内容量并规划每日新学量,复习按「每日复习」
 * 选择的动态/定量策略排期。
 */
export function PlanConfigScreen({ planId }: Props) {
  const router = useRouter();
  const { settings } = useAiSettings();
  const { plans, addPlan, updatePlan, resetProgress } = useRegularPlans();
  const plan = planId ? plans.find((item) => item.id === planId) ?? null : null;

  // 已有计划还原配置;数据尚未从存档加载完成时先按默认值展示,加载后重新初始化
  const configKey = plan ? `plan:${plan.id}` : planId ? `missing:${planId}` : '__new__';
  const initialConfig = plan ? planConfigFromPlan(plan) : DEFAULT_CONFIG;
  const initialWeekdays =
    plan && plan.weekdays.length > 0 ? [...plan.weekdays] : [...ALL_WEEKDAYS];
  const [initKey, setInitKey] = useState(configKey);
  const [title, setTitle] = useState(initialConfig.title);
  const [totalText, setTotalText] = useState(String(initialConfig.totalAmount));
  const [unitLabel, setUnitLabel] = useState(initialConfig.unitLabel);
  const [dailyNew, setDailyNew] = useState(initialConfig.dailyNew);
  const [reviewStrategy, setReviewStrategy] = useState<ReviewStrategy>(
    initialConfig.reviewStrategy,
  );
  const [memoryRounds, setMemoryRounds] = useState(initialConfig.memoryRounds);
  const [tab, setTab] = useState<TabKey>('new');
  const [metaOpen, setMetaOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [error, setError] = useState('');
  // 每日新学:学习内容照片 + 时间照片 + 给 AI 的一次性要求
  const [contentImages, setContentImages] = useState<string[]>(
    plan?.scopeImages ? [...plan.scopeImages] : [],
  );
  const [timeImages, setTimeImages] = useState<string[]>(
    plan?.timeImages ? [...plan.timeImages] : [],
  );
  const [contentNote, setContentNote] = useState(
    plan?.memoryNotes?.[memoryModeOfStrategy(initialConfig.reviewStrategy)] ?? '',
  );
  const [timeNote, setTimeNote] = useState(plan?.timeNote ?? '');
  // AI 识别内容时生成的每日新学 / 复习副标题(按学习日顺序)
  const [dayContents, setDayContents] = useState<PlanDayContent[] | undefined>(
    plan?.dayContents ? [...plan.dayContents] : undefined,
  );
  const [weekdays, setWeekdays] = useState<number[]>(initialWeekdays);
  const [pickingTarget, setPickingTarget] = useState<'content' | 'time' | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  // 上次 AI 规划对应的照片与要求快照;与当前不一致时保存前重新规划
  const [analysisContent, setAnalysisContent] = useState<string[] | null>(
    plan?.scopeImages ? [...plan.scopeImages] : null,
  );
  const [analysisTime, setAnalysisTime] = useState<string[]>(
    plan?.timeImages ? [...plan.timeImages] : [],
  );
  const [analysisNotes, setAnalysisNotes] = useState<string | null>(
    noteKeyOf(
      plan?.memoryNotes?.[memoryModeOfStrategy(initialConfig.reviewStrategy)] ?? '',
      plan?.timeNote ?? '',
      reviewKeyOf(initialConfig.reviewStrategy, initialConfig.memoryRounds),
      initialWeekdays,
    ),
  );

  if (configKey !== initKey) {
    setInitKey(configKey);
    const next = plan ? planConfigFromPlan(plan) : DEFAULT_CONFIG;
    setTitle(next.title);
    setTotalText(String(next.totalAmount));
    setUnitLabel(next.unitLabel);
    setDailyNew(next.dailyNew);
    setReviewStrategy(next.reviewStrategy);
    setMemoryRounds(next.memoryRounds);
    setError('');
    setContentImages(plan?.scopeImages ? [...plan.scopeImages] : []);
    setTimeImages(plan?.timeImages ? [...plan.timeImages] : []);
    setContentNote(plan?.memoryNotes?.[memoryModeOfStrategy(next.reviewStrategy)] ?? '');
    setTimeNote(plan?.timeNote ?? '');
    setDayContents(plan?.dayContents ? [...plan.dayContents] : undefined);
    const nextWeekdays =
      plan && plan.weekdays.length > 0 ? [...plan.weekdays] : [...ALL_WEEKDAYS];
    setWeekdays(nextWeekdays);
    setAnalysisContent(plan?.scopeImages ? [...plan.scopeImages] : null);
    setAnalysisTime(plan?.timeImages ? [...plan.timeImages] : []);
    setAnalysisNotes(
      noteKeyOf(
        plan?.memoryNotes?.[memoryModeOfStrategy(next.reviewStrategy)] ?? '',
        plan?.timeNote ?? '',
        reviewKeyOf(next.reviewStrategy, next.memoryRounds),
        nextWeekdays,
      ),
    );
    setPickingTarget(null);
    setAnalyzing(false);
  }

  const totalAmount = Math.max(1, Number.parseInt(totalText, 10) || 1);
  const perGroup = perGroupUnits(unitLabel);
  const newOptions = useMemo(
    () => buildAmountOptions(totalAmount, perGroup),
    [totalAmount, perGroup],
  );
  // 改总量 / 单位后,原选择可能不在候选里,展示与保存都用最近一档
  const effectiveDailyNew = nearestAmount(dailyNew, newOptions);
  const effectiveRounds = nearestAmount(memoryRounds, ROUND_OPTIONS);

  const learned = plan ? Math.min(learnedUnits(plan), totalAmount) : 0;
  const mastered = plan ? Math.min(masteredUnits(plan), learned) : 0;
  const percent = Math.max(0, Math.min(100, Math.round((learned / totalAmount) * 100)));
  const masteredPercent = Math.max(
    0,
    Math.min(100, Math.round((mastered / totalAmount) * 100)),
  );
  // 当前设置下的规划快照:照片 / 一次性要求 / 复习策略 / 学习日变化后,保存前重新让 AI 规划
  const analysisFresh =
    sameImages(analysisContent, contentImages) &&
    sameImages(analysisTime, timeImages) &&
    analysisNotes ===
      noteKeyOf(
        contentNote,
        timeNote,
        reviewKeyOf(reviewStrategy, effectiveRounds),
        weekdays,
      );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const openMeta = () => {
    setMetaOpen(true);
  };

  const applyMeta = (nextTitle: string) => {
    setTitle(nextTitle);
    setMetaOpen(false);
  };

  /** 切换学习日;至少保留一天 */
  const toggleWeekday = (day: number) => {
    setWeekdays((prev) => {
      if (prev.includes(day)) {
        return prev.length === 1 ? prev : prev.filter((d) => d !== day);
      }
      return [...prev, day];
    });
    setError('');
  };

  /** AI 已配置时,按照片与一次性要求识别内容并规划每日新学量 */
  const runAnalysis = async (): Promise<ScopeAnalysis | null> => {
    const apiKey = settings.apiKeys[settings.providerId] ?? '';
    if (!apiKey) {
      setError('照片需要 AI 识别:请先在规律任务页右上角的 AI 设置中填写 API Key');
      return null;
    }
    setError('');
    setAnalyzing(true);
    try {
      const result = await analyzeScopeWithAi(
        {
          title,
          images: contentImages,
          timeImages,
          contentNote: contentNote.trim() || undefined,
          timeNote: timeNote.trim() || undefined,
          weekdays,
          reviewStrategy,
          memoryRounds: effectiveRounds,
          unitLabel,
        },
        settings.providerId,
        settings.customModel,
        apiKey,
      );
      setTotalText(String(result.totalAmount));
      setUnitLabel(result.unitLabel);
      setDailyNew(result.dailyNew);
      setDayContents(result.dayContents);
      setTitle((prev) => (isDefaultTitle(prev) ? result.title : prev));
      setAnalysisContent(contentImages);
      setAnalysisTime(timeImages);
      setAnalysisNotes(
        noteKeyOf(
          contentNote,
          timeNote,
          reviewKeyOf(reviewStrategy, effectiveRounds),
          weekdays,
        ),
      );
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI 规划失败,请重试');
      setAnalysisContent(null);
      return null;
    } finally {
      setAnalyzing(false);
    }
  };

  /** 从相册添加学习内容 / 时间照片(保存时交给 AI 规划) */
  const pickPhotos = async (target: 'content' | 'time') => {
    if (pickingTarget || analyzing) return;
    const current = target === 'content' ? contentImages : timeImages;
    if (current.length >= MAX_PHOTOS) {
      setError(`最多添加 ${MAX_PHOTOS} 张照片`);
      return;
    }
    setError('');
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - current.length,
    });
    if (picked.canceled || picked.assets.length === 0) return;
    setPickingTarget(target);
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
      const next = [...current, ...added].slice(0, MAX_PHOTOS);
      if (target === 'content') setContentImages(next);
      else setTimeImages(next);
    } finally {
      setPickingTarget(null);
    }
  };

  /** 移除照片:保存时会按当前照片与要求重新规划 */
  const removePhoto = (target: 'content' | 'time', index: number) => {
    if (analyzing) return;
    if (target === 'content') {
      setContentImages((prev) => prev.filter((_, i) => i !== index));
    } else {
      setTimeImages((prev) => prev.filter((_, i) => i !== index));
    }
    setError('');
  };

  const save = async () => {
    if (analyzing) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError('请填写计划名称:点击顶部卡片修改');
      return;
    }

    let planTitle = trimmed;
    let total = Number.parseInt(totalText, 10);
    let unit = unitLabel;
    let daily = effectiveDailyNew;
    let contents = dayContents;

    // 有内容照片时:照片 / 要求或复习设置变过,先按当前「每日复习」策略重新规划
    if (contentImages.length > 0 && !analysisFresh) {
      const result = await runAnalysis();
      if (!result) return;
      total = result.totalAmount;
      unit = result.unitLabel;
      daily = result.dailyNew;
      contents = result.dayContents;
      if (isDefaultTitle(trimmed)) planTitle = result.title || planTitle;
    }

    if (!Number.isFinite(total) || total < 1 || total > 100_000) {
      setError('总数量请填写 1–100000 之间的整数');
      return;
    }
    // 已有计划进行中且打过卡时保留原开始日;未开始/已结束/无进度则从今天重新开始
    const today = new Date();
    const todayKey = dateKeyOf(today);
    const todayIdx = dayIndex(todayKey);
    const startIdx = plan ? dayIndex(plan.startDateKey) : null;
    const endIdx = plan ? dayIndex(planEndDateKey(plan)) : null;
    const started = plan != null && todayIdx != null && startIdx != null && todayIdx >= startIdx;
    const ended = plan != null && todayIdx != null && endIdx != null && todayIdx > endIdx;
    const hasProgress = plan != null && Object.keys(plan.progress).length > 0;
    const startDateKey =
      plan && !ended && (!started || hasProgress) ? plan.startDateKey : todayKey;

    const next = buildRegularPlan({
      plan,
      title: planTitle,
      totalAmount: total,
      unitLabel: unit,
      dailyNew: daily,
      reviewStrategy,
      memoryRounds: effectiveRounds,
      startDateKey,
      weekdays,
      scopeImages: contentImages,
      timeImages,
      timeNote: timeNote.trim() || undefined,
      contentNote: contentNote.trim(),
      dayContents: contents,
    });
    if (plan) updatePlan(next);
    else addPlan(next);
    goBack();
  };

  const confirmReset = () => {
    if (!plan) return;
    resetProgress(plan.id);
    setResetOpen(false);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={goBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="返回"
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{plan ? '修改计划' : '新建计划'}</Text>
        <View style={styles.headerSide} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* 顶部范围卡片:点击改名;右侧重置清空进度 */}
        <View style={styles.planCard}>
          <Pressable
            onPress={openMeta}
            accessibilityRole="button"
            accessibilityLabel="修改计划名称"
            style={({ pressed }) => [styles.planMain, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={['#6366F1', '#4338CA']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cover}
            >
              <Ionicons name="book-outline" size={24} color="#FFFFFF" />
            </LinearGradient>

            <View style={styles.planInfo}>
              <Text style={styles.planTitle} numberOfLines={1}>
                {title.trim() || '未命名计划'}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${percent}%` as DimensionValue }]}
                />
              </View>
              <View style={styles.statsRow}>
                <View style={styles.dot} />
                <Text style={styles.statText}>已掌握 {masteredPercent}%</Text>
                <View style={[styles.dot, styles.dotLearned]} />
                <Text style={styles.statText}>已学 {percent}%</Text>
              </View>
            </View>
          </Pressable>

          {plan ? (
            <Pressable
              onPress={() => setResetOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="重置学习进度"
              style={({ pressed }) => [styles.resetButton, pressed && styles.pressed]}
            >
              <Ionicons name="refresh-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.resetText}>重置</Text>
            </Pressable>
          ) : null}
        </View>

        {/* 每日新学 / 每日复习 */}
        <View style={styles.tabCard}>
          <View style={styles.tabHeader}>
            <Pressable
              onPress={() => {
                setTab('new');
                setError('');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'new' }}
              style={styles.tabItem}
            >
              <Text style={[styles.tabText, tab === 'new' && styles.tabTextActive]}>
                每日新学
              </Text>
              {tab === 'new' ? <View style={styles.tabIndicator} /> : null}
            </Pressable>
            <Pressable
              onPress={() => {
                setTab('review');
                setError('');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'review' }}
              style={styles.tabItem}
            >
              <Text style={[styles.tabText, tab === 'review' && styles.tabTextActive]}>
                每日复习
              </Text>
              {tab === 'review' ? <View style={styles.tabIndicator} /> : null}
            </Pressable>
          </View>

          <View style={styles.tabBody}>
            {tab === 'new' ? (
              <View style={styles.photoPanel}>
                <PhotoInputSection
                  title="录入学习内容"
                  icon="images-outline"
                  uploadTitle="添加学习内容照片"
                  uploadSub={`教材目录 / 单词表 / 题目页 · 最多 ${MAX_PHOTOS} 张`}
                  images={contentImages}
                  picking={pickingTarget === 'content'}
                  disabled={analyzing}
                  onPick={() => void pickPhotos('content')}
                  onRemove={(index) => removePhoto('content', index)}
                />
                <TextInput
                  value={contentNote}
                  onChangeText={(value) => {
                    setContentNote(value);
                    if (error) setError('');
                  }}
                  style={styles.noteInput}
                  placeholder="给 AI 的要求"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  textAlignVertical="top"
                  maxLength={200}
                  editable={!analyzing}
                  accessibilityLabel="对学习内容的一次性要求"
                />

                <View style={styles.sectionDivider} />

                <PhotoInputSection
                  title="录入时间"
                  icon="time-outline"
                  uploadTitle="添加时间安排照片"
                  uploadSub={`课表 / 作息安排图 · 最多 ${MAX_PHOTOS} 张`}
                  images={timeImages}
                  picking={pickingTarget === 'time'}
                  disabled={analyzing}
                  onPick={() => void pickPhotos('time')}
                  onRemove={(index) => removePhoto('time', index)}
                />

                <View style={styles.weekdayBlock}>
                  <Text style={styles.weekdayLabel}>每周学习日</Text>
                  <View style={styles.weekdayRow}>
                    {WEEKDAY_ORDER.map((day) => {
                      const active = weekdays.includes(day);
                      return (
                        <Pressable
                          key={day}
                          onPress={() => toggleWeekday(day)}
                          disabled={analyzing}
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
                </View>

                <TextInput
                  value={timeNote}
                  onChangeText={(value) => {
                    setTimeNote(value);
                    if (error) setError('');
                  }}
                  style={styles.noteInput}
                  placeholder="给 AI 的要求"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  textAlignVertical="top"
                  maxLength={200}
                  editable={!analyzing}
                  accessibilityLabel="对时间安排的一次性要求"
                />
              </View>
            ) : (
              <>
                <View style={styles.reviewList}>
                  <ReviewCard
                    icon="pulse-outline"
                    title="动态复习"
                    description="根据艾宾浩斯曲线,自动安排每日任务"
                    recommended
                    active={reviewStrategy === 'dynamic'}
                    onPress={() => setReviewStrategy('dynamic')}
                  />
                  <ReviewCard
                    icon="repeat-outline"
                    title="多轮复习"
                    description="学过的内容按轮数滚动复习,越学越牢"
                    active={reviewStrategy === 'multi_round'}
                    onPress={() => setReviewStrategy('multi_round')}
                  />
                </View>

                {reviewStrategy === 'multi_round' ? (
                  <AmountList
                    options={ROUND_OPTIONS}
                    value={effectiveRounds}
                    unitLabel={unitLabel}
                    perGroup={perGroup}
                    suffix="轮"
                    labelPrefix="复习"
                    describe={(value) => `每份内容复习 ${value} 遍`}
                    onChange={(value) => {
                      setMemoryRounds(value);
                      setError('');
                    }}
                  />
                ) : (
                  <View style={styles.dynamicHint}>
                    <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
                    <Text style={styles.dynamicHintText}>
                      每日复习量会按新学进度自动安排,到期内容不会遗漏
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <Pressable
          onPress={() => void save()}
          disabled={analyzing}
          accessibilityRole="button"
          accessibilityLabel={analyzing ? 'AI 正在规划' : '保存计划'}
          style={({ pressed }) => [
            styles.saveButton,
            analyzing && styles.saveButtonBusy,
            pressed && !analyzing && styles.saveButtonPressed,
          ]}
        >
          {analyzing ? (
            <>
              <ActivityIndicator size="small" color={colors.onPrimary} />
              <Text style={styles.saveText}>AI 规划中…</Text>
            </>
          ) : (
            <Text style={styles.saveText}>保存计划</Text>
          )}
        </Pressable>
      </View>

      <PlanMetaModal
        visible={metaOpen}
        title={title}
        onCancel={() => setMetaOpen(false)}
        onSave={applyMeta}
      />
      <ResetProgressModal
        visible={resetOpen}
        planTitle={plan?.title ?? ''}
        onCancel={() => setResetOpen(false)}
        onConfirm={confirmReset}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  headerSide: {
    width: 44,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 20,
    gap: 14,
  },

  /* 顶部范围卡片 */
  planCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: 14,
    ...shadow.card,
  },
  planMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  cover: {
    width: 68,
    height: 74,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planInfo: {
    flex: 1,
    gap: 8,
    paddingRight: 54,
  },
  planTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  dotLearned: {
    marginLeft: 6,
    backgroundColor: colors.primaryBorder,
  },
  statText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  resetButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 26,
    paddingHorizontal: 4,
  },
  resetText: {
    fontSize: 12,
    color: colors.textSecondary,
  },

  /* 标签卡 */
  tabCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    overflow: 'hidden',
    ...shadow.card,
  },
  tabHeader: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
  },
  tabText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    width: 34,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  tabBody: {
    paddingHorizontal: 10,
    paddingBottom: 4,
  },

  /* 每日新学:学习内容 / 时间两块照片录入 */
  photoPanel: {
    paddingTop: 12,
    paddingHorizontal: 2,
    gap: 12,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
  noteInput: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
    outlineStyle: 'solid',
    outlineWidth: 0,
    outlineColor: 'transparent',
  },
  weekdayBlock: {
    gap: 6,
  },
  weekdayLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  weekdayRow: {
    flexDirection: 'row',
    gap: 6,
  },
  weekChip: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryBorder,
  },
  weekChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  weekChipTextActive: {
    color: colors.primary,
  },
  photoAddChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  photoAddText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  uploadZone: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 26,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  uploadTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  uploadSub: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
    textAlign: 'center',
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  thumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbAdd: {
    width: 72,
    height: 72,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  thumbAddText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },

  /* 每日数量滚轮 */
  amountWindow: {
    height: ROW_HEIGHT * VISIBLE_ROWS,
    overflow: 'hidden',
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 26,
    zIndex: 1,
  },
  fadeTop: {
    top: 0,
  },
  fadeBottom: {
    bottom: 0,
  },
  amountRow: {
    height: ROW_HEIGHT,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 40,
  },
  amountRowActive: {
    backgroundColor: colors.primarySoft,
  },
  amountCheck: {
    position: 'absolute',
    left: 12,
  },
  amountValue: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  amountValueActive: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  amountSub: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  /* 复习策略 */
  reviewList: {
    gap: 10,
    paddingTop: 12,
    paddingHorizontal: 2,
  },
  reviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  reviewCardActive: {
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  reviewIcon: {
    width: 28,
    textAlign: 'center',
  },
  reviewBody: {
    flex: 1,
    gap: 3,
  },
  reviewTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reviewTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  reviewTitleActive: {
    color: colors.primary,
  },
  recommendBadge: {
    height: 18,
    paddingHorizontal: 6,
    borderRadius: 5,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.primary,
  },
  reviewDesc: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  dynamicHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 22,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  dynamicHintText: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },

  /* 底部保存 */
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
  },
  saveButton: {
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...shadow.raised,
  },
  saveButtonBusy: {
    opacity: 0.75,
  },
  saveButtonPressed: {
    backgroundColor: colors.primaryPressed,
  },
  saveText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.danger,
    textAlign: 'center',
  },

  /* 弹窗通用 */
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  metaCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingVertical: 18,
    paddingHorizontal: 18,
    ...shadow.card,
  },
  metaTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 12,
    marginBottom: 6,
  },
  fieldBox: {
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  fieldBoxFocused: {
    borderWidth: 2,
    borderColor: '#101010',
  },
  fieldInput: {
    height: '100%',
    paddingVertical: 0,
    fontSize: 14,
    color: colors.text,
    outlineStyle: 'solid',
    outlineWidth: 0,
    outlineColor: 'transparent',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  modalButton: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancel: {
    backgroundColor: colors.surfaceMuted,
  },
  modalConfirm: {
    backgroundColor: colors.primary,
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 330,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingVertical: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
    ...shadow.card,
  },
  confirmIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  confirmText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  dangerButton: {
    backgroundColor: colors.danger,
  },
  dangerButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.6,
  },
});
