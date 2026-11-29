import { useCallback, useMemo, useState } from 'react';
import {
  Animated,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useModuleOrder } from '@/modules/order';
import type { AppModule } from '@/modules/types';
import { colors, radius, shadow } from '@/theme';

/** 行高 64 + 间距 10,拖动时按这个步长换算目标位置 */
const ROW_STRIDE = 74;

const pad = (n: number) => String(n).padStart(2, '0');

interface RowProps {
  module: AppModule;
  index: number;
  count: number;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (from: number, to: number) => void;
}

/** 可拖动排序的模块行:右侧把手上下拖动调整顺序 */
function ModuleRow({ module, index, count, onDragStart, onDragEnd, onMove }: RowProps) {
  // 惰性初始化,实例跨渲染稳定;不用 ref,避免渲染期读取 ref
  const [translateY] = useState(() => new Animated.Value(0));
  const [dragging, setDragging] = useState(false);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, gesture) => Math.abs(gesture.dy) > 3,
        onPanResponderGrant: () => {
          setDragging(true);
          onDragStart();
        },
        onPanResponderMove: (_e, gesture) => {
          translateY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_e, gesture) => {
          const target = Math.max(
            0,
            Math.min(count - 1, index + Math.round(gesture.dy / ROW_STRIDE)),
          );
          setDragging(false);
          translateY.setValue(0);
          onDragEnd();
          if (target !== index) onMove(index, target);
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          translateY.setValue(0);
          onDragEnd();
        },
      }),
    [count, index, onDragEnd, onDragStart, onMove, translateY],
  );

  return (
    <Animated.View
      style={[
        styles.row,
        dragging && styles.rowDragging,
        { transform: [{ translateY }] },
      ]}
    >
      <View style={styles.indexPill}>
        <Text style={styles.indexText}>{pad(index + 1)}</Text>
      </View>
      <View style={styles.iconWrap}>
        <Ionicons name={module.icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>{module.title}</Text>
        <Text style={styles.rowId}>{module.id}</Text>
      </View>
      <View
        style={styles.dragHandle}
        hitSlop={8}
        accessibilityRole="adjustable"
        accessibilityLabel={`拖动调整 ${module.title} 的顺序`}
        {...panResponder.panHandlers}
      >
        <Ionicons name="reorder-three-outline" size={22} color={colors.textMuted} />
      </View>
    </Animated.View>
  );
}

/** 管理模块界面:拖动右侧把手调整顺序,顶部模块栏同步生效 */
export default function ModuleManagerScreen() {
  const { modules, moveModule } = useModuleOrder();
  const [dragging, setDragging] = useState(false);

  const handleDragStart = useCallback(() => setDragging(true), []);
  const handleDragEnd = useCallback(() => setDragging(false), []);
  const handleMove = useCallback(
    (from: number, to: number) => moveModule(from, to),
    [moveModule],
  );

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.list}
      scrollEnabled={!dragging}
    >
      <Text style={styles.hint}>
        按住右侧把手上下拖动调整模块顺序,顶部模块栏会同步更新并保存。
      </Text>
      {modules.map((module, index) => (
        <ModuleRow
          key={module.id}
          module={module}
          index={index}
          count={modules.length}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onMove={handleMove}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.bg,
  },
  list: {
    padding: 16,
    gap: 10,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  row: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingLeft: 12,
    paddingRight: 6,
    ...shadow.card,
  },
  rowDragging: {
    zIndex: 10,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    ...shadow.raised,
  },
  indexPill: {
    width: 30,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  rowId: {
    fontSize: 12,
    color: colors.textMuted,
  },
  dragHandle: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
