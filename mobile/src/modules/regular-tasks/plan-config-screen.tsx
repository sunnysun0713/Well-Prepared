import { useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { dateKeyOf, dayIndex } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import { planEndDateKey } from './plan';
import {
  buildAmountOptions,
  buildRegularPlan,
  estimateFinish,
  learnedUnits,
  masteredUnits,
  nearestAmount,
  perGroupUnits,
  planConfigFromPlan,
  type FinishEstimate,
  type PlanConfigValues,
} from './plan-config';
import { useRegularPlans } from './store';
import type { ReviewStrategy } from './types';

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const UNIT_OPTIONS = ['词', '页', '题', '课', '组'] as const;
/** 每日数量列表的单行高度与可见行数 */
const ROW_HEIGHT = 68;
const VISIBLE_ROWS = 5;

/** 新建计划的默认值:用户先点顶部卡片改成自己的范围 */
const DEFAULT_CONFIG: PlanConfigValues = {
  title: '新学习计划',
  totalAmount: 300,
  unitLabel: '词',
  dailyNew: 30,
  reviewStrategy: 'dynamic',
  dailyReview: 30,
};

type TabKey = 'new' | 'review';

/** 完整日期文案(计划跨年时也能看清年份) */
function fullDate(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

/* ============================== 每日数量选择 ============================== */

interface AmountListProps {
  options: number[];
  value: number;
  unitLabel: string;
  perGroup: number;
  onChange: (value: number) => void;
}

/**
 * 每日数量滚轮列表(对齐参考图):
 * 中间一行为当前值,左侧蓝色对勾,同行显示「共 N 组,每组约 X」;
 * 上下行为灰色候选值,滑动停稳后吸附到最近一档。
 */
function AmountList({ options, value, unitLabel, perGroup, onChange }: AmountListProps) {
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
              accessibilityLabel={`每日 ${option} ${unitLabel}`}
              style={[styles.amountRow, active && styles.amountRowActive]}
            >
              {active ? (
                <View style={styles.amountCheck}>
                  <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                </View>
              ) : null}
              <Text style={[styles.amountValue, active && styles.amountValueActive]}>
                {option}
                {unitLabel}
              </Text>
              {active ? (
                <Text style={styles.amountSub} numberOfLines={1}>
                  共 {Math.round(option / perGroup)} 组,每组约 {perGroup}
                  {unitLabel}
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

/* ============================== 预计学完 ============================== */

function EstimateRow({ estimate }: { estimate: FinishEstimate }) {
  if (estimate.done) {
    return (
      <View style={styles.estimateRow}>
        <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
        <Text style={styles.estimateText}> 全部内容已学完</Text>
      </View>
    );
  }
  return (
    <View style={styles.estimateRow}>
      <Text style={styles.estimateText}>预计 </Text>
      {estimate.endDate ? (
        <Text style={styles.estimateDate}>{fullDate(estimate.endDate)}</Text>
      ) : (
        <Text style={styles.estimateDate}>—</Text>
      )}
      <Text style={styles.estimateText}> 学完 · 剩余 {estimate.daysLeft} 天</Text>
    </View>
  );
}

/* ============================== 复习策略卡 ============================== */

interface ReviewCardProps {
  icon: 'pulse-outline' | 'locate-outline';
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

/* ============================== 计划信息弹窗 ============================== */

interface MetaDraft {
  title: string;
  totalText: string;
  unitLabel: string;
}

interface MetaModalProps {
  visible: boolean;
  title: string;
  totalText: string;
  unitLabel: string;
  onCancel: () => void;
  onSave: (draft: MetaDraft) => void;
}

/** 修改计划名称与总数量:顶部卡片入口 */
function PlanMetaModal({
  visible,
  title,
  totalText,
  unitLabel,
  onCancel,
  onSave,
}: MetaModalProps) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftTotal, setDraftTotal] = useState(totalText);
  const [draftUnit, setDraftUnit] = useState(unitLabel);
  const [focused, setFocused] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraftTitle(title);
      setDraftTotal(totalText);
      setDraftUnit(unitLabel);
      setFocused(null);
      setError('');
    }
  }

  const save = () => {
    const trimmed = draftTitle.trim();
    const total = Number.parseInt(draftTotal, 10);
    if (!trimmed) {
      setError('请填写计划名称');
      return;
    }
    if (!Number.isFinite(total) || total < 1 || total > 100_000) {
      setError('总数量请填写 1–100000 之间的整数');
      return;
    }
    onSave({ title: trimmed, totalText: String(total), unitLabel: draftUnit });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
          <View style={styles.metaCard}>
            <Text style={styles.metaTitle}>计划信息</Text>

            <Text style={styles.fieldLabel}>计划名称</Text>
            <View style={[styles.fieldBox, focused === 'title' && styles.fieldBoxFocused]}>
              <TextInput
                value={draftTitle}
                onChangeText={(value) => {
                  setDraftTitle(value);
                  if (error) setError('');
                }}
                onFocus={() => setFocused('title')}
                onBlur={() => setFocused(null)}
                style={styles.fieldInput}
                placeholder="如:四级高频700词"
                placeholderTextColor={colors.textMuted}
                maxLength={16}
                autoFocus
                accessibilityLabel="计划名称"
              />
            </View>

            <Text style={styles.fieldLabel}>总数量</Text>
            <View style={styles.totalRow}>
              <View
                style={[
                  styles.fieldBox,
                  styles.totalInputBox,
                  focused === 'total' && styles.fieldBoxFocused,
                ]}
              >
                <TextInput
                  value={draftTotal}
                  onChangeText={(value) => {
                    setDraftTotal(value.replace(/[^0-9]/g, '').slice(0, 6));
                    if (error) setError('');
                  }}
                  onFocus={() => setFocused('total')}
                  onBlur={() => setFocused(null)}
                  style={styles.fieldInput}
                  keyboardType="numeric"
                  placeholder="739"
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel="总数量"
                />
              </View>
              <View style={styles.unitRow}>
                {UNIT_OPTIONS.map((unit) => {
                  const active = draftUnit === unit;
                  return (
                    <Pressable
                      key={unit}
                      onPress={() => setDraftUnit(unit)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      style={({ pressed }) => [
                        styles.unitChip,
                        active && styles.unitChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[styles.unitChipText, active && styles.unitChipTextActive]}
                      >
                        {unit}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Text style={styles.metaHint}>总数量用于计算学习进度和预计完成日期</Text>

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
                accessibilityLabel="保存计划信息"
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
 * 顶部范围卡片(可改名 / 改总量 / 重置进度) + 每日新学 / 每日复习两个标签。
 * 每日新学用滚轮列表直接选每天学多少;每日复习在动态复习(艾宾浩斯)
 * 与定量复习(自己选每日复习量)之间切换。底部保存计划。
 */
export function PlanConfigScreen({ planId }: Props) {
  const router = useRouter();
  const { plans, addPlan, updatePlan, resetProgress } = useRegularPlans();
  const plan = planId ? plans.find((item) => item.id === planId) ?? null : null;

  // 已有计划还原配置;数据尚未从存档加载完成时先按默认值展示,加载后重新初始化
  const configKey = plan ? `plan:${plan.id}` : planId ? `missing:${planId}` : '__new__';
  const initialConfig = plan ? planConfigFromPlan(plan) : DEFAULT_CONFIG;
  const [initKey, setInitKey] = useState(configKey);
  const [title, setTitle] = useState(initialConfig.title);
  const [totalText, setTotalText] = useState(String(initialConfig.totalAmount));
  const [unitLabel, setUnitLabel] = useState(initialConfig.unitLabel);
  const [dailyNew, setDailyNew] = useState(initialConfig.dailyNew);
  const [reviewStrategy, setReviewStrategy] = useState<ReviewStrategy>(
    initialConfig.reviewStrategy,
  );
  const [dailyReview, setDailyReview] = useState(initialConfig.dailyReview);
  const [tab, setTab] = useState<TabKey>('new');
  const [metaOpen, setMetaOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [error, setError] = useState('');

  if (configKey !== initKey) {
    setInitKey(configKey);
    const next = plan ? planConfigFromPlan(plan) : DEFAULT_CONFIG;
    setTitle(next.title);
    setTotalText(String(next.totalAmount));
    setUnitLabel(next.unitLabel);
    setDailyNew(next.dailyNew);
    setReviewStrategy(next.reviewStrategy);
    setDailyReview(next.dailyReview);
    setError('');
  }

  const totalAmount = Math.max(1, Number.parseInt(totalText, 10) || 1);
  const perGroup = perGroupUnits(unitLabel);
  const newOptions = useMemo(
    () => buildAmountOptions(totalAmount, perGroup),
    [totalAmount, perGroup],
  );
  const reviewOptions = useMemo(
    () => buildAmountOptions(totalAmount, perGroup, 30),
    [totalAmount, perGroup],
  );
  // 改总量 / 单位后,原选择可能不在候选里,展示与保存都用最近一档
  const effectiveDailyNew = nearestAmount(dailyNew, newOptions);
  const effectiveDailyReview = nearestAmount(dailyReview, reviewOptions);

  const learned = plan ? Math.min(learnedUnits(plan), totalAmount) : 0;
  const mastered = plan ? Math.min(masteredUnits(plan), learned) : 0;
  const percent = Math.max(0, Math.min(100, Math.round((learned / totalAmount) * 100)));
  const estimate = estimateFinish({
    totalAmount,
    dailyNew: effectiveDailyNew,
    unitLabel,
    startDateKey: plan?.startDateKey ?? dateKeyOf(new Date()),
    weekdays: plan?.weekdays ?? ALL_WEEKDAYS,
    learnedUnits: learned,
  });

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const openMeta = () => {
    setMetaOpen(true);
  };

  const applyMeta = (draft: MetaDraft) => {
    const nextTotal = Math.max(1, Number.parseInt(draft.totalText, 10) || 1);
    const nextPerGroup = perGroupUnits(draft.unitLabel);
    setTitle(draft.title);
    setTotalText(draft.totalText);
    setUnitLabel(draft.unitLabel);
    setDailyNew(nearestAmount(dailyNew, buildAmountOptions(nextTotal, nextPerGroup)));
    setDailyReview(
      nearestAmount(dailyReview, buildAmountOptions(nextTotal, nextPerGroup, 30)),
    );
    setMetaOpen(false);
  };

  const save = () => {
    const trimmed = title.trim();
    const total = Number.parseInt(totalText, 10);
    if (!trimmed) {
      setError('请填写计划名称:点击顶部卡片修改');
      return;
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
      title: trimmed,
      totalAmount: total,
      unitLabel,
      dailyNew: effectiveDailyNew,
      reviewStrategy,
      dailyReview: effectiveDailyReview,
      startDateKey,
      weekdays: plan?.weekdays ?? ALL_WEEKDAYS,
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
        {/* 顶部范围卡片:点击改名 / 改总量;右侧重置清空进度 */}
        <View style={styles.planCard}>
          <Pressable
            onPress={openMeta}
            accessibilityRole="button"
            accessibilityLabel="修改计划名称与总数量"
            style={({ pressed }) => [styles.planMain, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={['#6366F1', '#4338CA']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cover}
            >
              <Ionicons name="book-outline" size={22} color="#FFFFFF" />
              <Text style={styles.coverLabel} numberOfLines={1}>
                {unitLabel}
              </Text>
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
                <Text style={styles.statText}>已掌握 {mastered}</Text>
                <View style={[styles.dot, styles.dotLearned]} />
                <Text style={styles.statText}>已学 {learned}</Text>
                <Text style={styles.totalText}>
                  {totalAmount}
                  {unitLabel}
                </Text>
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
              <AmountList
                options={newOptions}
                value={effectiveDailyNew}
                unitLabel={unitLabel}
                perGroup={perGroup}
                onChange={(value) => {
                  setDailyNew(value);
                  setError('');
                }}
              />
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
                    icon="locate-outline"
                    title="定量复习"
                    description="自主决定复习量,优先巩固最易遗忘的词"
                    active={reviewStrategy === 'fixed'}
                    onPress={() => setReviewStrategy('fixed')}
                  />
                </View>

                {reviewStrategy === 'fixed' ? (
                  <AmountList
                    options={reviewOptions}
                    value={effectiveDailyReview}
                    unitLabel={unitLabel}
                    perGroup={perGroup}
                    onChange={(value) => {
                      setDailyReview(value);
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

            <EstimateRow estimate={estimate} />
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <Pressable
          onPress={save}
          accessibilityRole="button"
          accessibilityLabel="保存计划"
          style={({ pressed }) => [styles.saveButton, pressed && styles.saveButtonPressed]}
        >
          <Text style={styles.saveText}>保存计划</Text>
        </Pressable>
      </View>

      <PlanMetaModal
        visible={metaOpen}
        title={title}
        totalText={totalText}
        unitLabel={unitLabel}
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
    width: 56,
    height: 74,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  coverLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.92)',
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
  totalText: {
    marginLeft: 'auto',
    fontSize: 11,
    color: colors.textMuted,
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

  /* 预计完成 */
  estimateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 4,
    paddingVertical: 12,
  },
  estimateText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  estimateDate: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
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
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.raised,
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
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  totalInputBox: {
    width: 96,
  },
  unitRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  unitChip: {
    minWidth: 34,
    height: 32,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  unitChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  unitChipTextActive: {
    color: colors.onPrimary,
  },
  metaHint: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 8,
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
