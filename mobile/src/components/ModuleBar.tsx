import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { AppModule } from '@/modules/types';
import { colors, radius } from '@/theme';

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

/** 顶部模块选择栏:分段式模块切换 + 右侧「管理模块」图标按钮 */
export function ModuleBar({ modules, activeId, onSelect, onManage }: Props) {
  // 记录每个模块的起始位置,横向滚动按模块吸附(一次挪动一个模块)
  const [offsets, setOffsets] = useState<number[]>([]);
  const recordOffset = (index: number, x: number) => {
    setOffsets((prev) => {
      if (prev[index] === x) return prev;
      const next = [...prev];
      next[index] = x;
      return next;
    });
  };
  const snapOffsets = offsets
    .filter((value): value is number => typeof value === 'number')
    .sort((a, b) => a - b);

  // Web 端 snapToOffsets 不生效:滚动停止后手动吸附到最近的模块起点
  const scrollRef = useRef<ScrollViewInstance>(null);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastX = useRef(0);
  useEffect(
    () => () => {
      if (snapTimer.current) clearTimeout(snapTimer.current);
    },
    [],
  );
  const handleScroll = (x: number) => {
    lastX.current = x;
    if (Platform.OS !== 'web' || snapOffsets.length === 0) return;
    if (snapTimer.current) clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => {
      const target = snapOffsets.reduce(
        (best, offset) =>
          Math.abs(offset - lastX.current) < Math.abs(best - lastX.current) ? offset : best,
        snapOffsets[0],
      );
      if (Math.abs(target - lastX.current) <= 1) return;
      scrollRef.current?.scrollTo({ x: target, animated: true });
    }, 160);
  };

  return (
    <View style={styles.container}>
      <View style={styles.scrollWrap}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.scroll}
          contentContainerStyle={styles.content}
          snapToOffsets={snapOffsets.length > 1 ? snapOffsets : undefined}
          decelerationRate="fast"
          disableIntervalMomentum
          scrollEventThrottle={16}
          onScroll={(e) => handleScroll(e.nativeEvent.contentOffset.x)}
        >
          {modules.map((m, index) => {
            const active = m.id === activeId;
            return (
              <Pressable
                key={m.id}
                onPress={() => onSelect(m.id)}
                onLayout={(e) => recordOffset(index, e.nativeEvent.layout.x)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.chip,
                  active && styles.chipActive,
                  pressed && !active && styles.pressed,
                ]}
              >
                <Ionicons
                  name={m.icon}
                  size={16}
                  color={active ? colors.onPrimary : colors.textSecondary}
                />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{m.title}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255, 255, 255, 0)', colors.surface]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.rightFade}
        />
      </View>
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
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingRight: 12,
  },
  scrollWrap: {
    flex: 1,
    position: 'relative',
  },
  scroll: {
    flex: 1,
  },
  /** 右缘渐隐:让滑到一半的模块胶囊自然淡出,而不是被生硬截断 */
  rightFade: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 28,
    zIndex: 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    // 右侧多留出与渐隐同宽的空间:滚到最右时最后一颗胶囊完整落在渐隐左侧
    paddingLeft: 12,
    paddingRight: 28,
    paddingVertical: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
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
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  pressed: {
    opacity: 0.6,
  },
});
