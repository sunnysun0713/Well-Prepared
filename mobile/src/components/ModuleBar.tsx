import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AppModule } from '@/modules/types';
import { colors, radius } from '@/theme';

/** 视口内同时完整显示的模块胶囊数量 */
const VISIBLE_COUNT = 3;
/** 模块胶囊之间的间距 */
const CHIP_GAP = 6;
/** 顶栏左右内边距、滚动区与管理按钮间距、管理按钮尺寸(用于首帧估算视口宽度) */
const CONTAINER_PADDING_H = 12;
const CONTAINER_GAP = 8;
const MANAGE_BUTTON_SIZE = 36;

interface Props {
  /** 按用户自定义顺序排列的模块 */
  modules: AppModule[];
  /** 当前激活模块 id */
  activeId: string;
  /** 选中某个模块 */
  onSelect: (id: string) => void;
  /** 点击「管理模块」入口 */
  onManage: () => void;
}

/** 顶部模块选择栏:一屏完整显示 3 个模块,左右滑动每次以 1 个模块为步长移动 + 右侧「管理模块」按钮 */
export function ModuleBar({ modules, activeId, onSelect, onManage }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const estimatedViewportWidth = Math.max(
    0,
    windowWidth - CONTAINER_PADDING_H * 2 - CONTAINER_GAP - MANAGE_BUTTON_SIZE,
  );
  const [measuredViewportWidth, setMeasuredViewportWidth] = useState(0);
  const viewportWidth = measuredViewportWidth > 0 ? measuredViewportWidth : estimatedViewportWidth;

  const visibleCount = Math.min(VISIBLE_COUNT, Math.max(1, modules.length));
  // 单个胶囊宽度与移动步长:保证 visibleCount 个胶囊恰好填满 ScrollView 视口,右侧绝不露出下一个模块的半截
  const chipWidth =
    viewportWidth > 0 ? (viewportWidth - CHIP_GAP * (visibleCount - 1)) / visibleCount : undefined;
  const step = chipWidth !== undefined ? chipWidth + CHIP_GAP : 0;
  const maxStepIndex = Math.max(0, modules.length - visibleCount);
  const snapOffsets =
    step > 0 ? Array.from({ length: maxStepIndex + 1 }, (_, i) => i * step) : [];

  const scrollRef = useRef<ScrollViewInstance>(null);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastX = useRef(0);
  const isDraggingRef = useRef(false);

  useEffect(
    () => () => {
      if (snapTimer.current) clearTimeout(snapTimer.current);
    },
    [],
  );

  const snapToNearestStep = () => {
    if (step <= 0 || maxStepIndex <= 0) return;
    const stepIndex = Math.min(
      maxStepIndex,
      Math.max(0, Math.round(lastX.current / step)),
    );
    const target = stepIndex * step;
    if (Math.abs(target - lastX.current) <= 1) return;
    scrollRef.current?.scrollTo({ x: target, animated: true });
  };

  const scheduleSnap = () => {
    if (step <= 0 || maxStepIndex <= 0) return;
    if (snapTimer.current) clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => {
      if (!isDraggingRef.current) {
        snapToNearestStep();
      }
    }, 120);
  };

  const handleScroll = (x: number) => {
    lastX.current = x;
    if (!isDraggingRef.current) {
      scheduleSnap();
    }
  };

  // 激活模块变化时,若不在当前可见的 3 个槽位内,按整步长滚动使其完整可见
  const activeIndex = modules.findIndex((m) => m.id === activeId);
  useEffect(() => {
    if (activeIndex < 0 || step <= 0 || maxStepIndex <= 0) return;
    const currentStep = Math.round(lastX.current / step);
    let targetStep = currentStep;
    if (activeIndex < currentStep) {
      targetStep = activeIndex;
    } else if (activeIndex >= currentStep + visibleCount) {
      targetStep = activeIndex - visibleCount + 1;
    }
    targetStep = Math.min(maxStepIndex, Math.max(0, targetStep));
    if (targetStep !== currentStep) {
      const targetX = targetStep * step;
      lastX.current = targetX;
      scrollRef.current?.scrollTo({ x: targetX, animated: true });
    }
  }, [activeIndex, maxStepIndex, step, visibleCount]);

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        onLayout={(e) => {
          const nextWidth = e.nativeEvent.layout.width;
          if (nextWidth > 0 && Math.abs(nextWidth - measuredViewportWidth) > 0.5) {
            setMeasuredViewportWidth(nextWidth);
          }
        }}
        snapToOffsets={snapOffsets.length > 1 ? snapOffsets : undefined}
        decelerationRate="fast"
        disableIntervalMomentum
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          isDraggingRef.current = true;
          if (snapTimer.current) clearTimeout(snapTimer.current);
        }}
        onScrollEndDrag={() => {
          isDraggingRef.current = false;
          scheduleSnap();
        }}
        onMomentumScrollBegin={() => {
          if (snapTimer.current) clearTimeout(snapTimer.current);
        }}
        onMomentumScrollEnd={() => {
          isDraggingRef.current = false;
          scheduleSnap();
        }}
        onScroll={(e) => handleScroll(e.nativeEvent.contentOffset.x)}
      >
        {modules.map((m) => {
          const active = m.id === activeId;
          return (
            <Pressable
              key={m.id}
              onPress={() => onSelect(m.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.chip,
                chipWidth !== undefined ? { width: chipWidth } : null,
                active && styles.chipActive,
                pressed && !active && styles.pressed,
              ]}
            >
              <Ionicons
                name={m.icon}
                size={16}
                color={active ? colors.onPrimary : colors.textSecondary}
              />
              <Text
                numberOfLines={1}
                style={[styles.chipText, active && styles.chipTextActive]}
              >
                {m.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        onPress={onManage}
        accessibilityRole="button"
        accessibilityLabel="管理模块"
        hitSlop={6}
        style={({ pressed }) => [styles.manageButton, pressed && styles.pressed]}
      >
        <Ionicons name="apps-outline" size={18} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CONTAINER_GAP,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingHorizontal: CONTAINER_PADDING_H,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CHIP_GAP,
    paddingVertical: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  chipActive: {
    backgroundColor: colors.primary,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  manageButton: {
    width: MANAGE_BUTTON_SIZE,
    height: MANAGE_BUTTON_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  pressed: {
    opacity: 0.6,
  },
});
