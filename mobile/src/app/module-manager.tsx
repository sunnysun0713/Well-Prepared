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

/** 行间距,与 list 的 gap 保持一致 */
const ROW_GAP = 10;

interface RowProps {
  module: AppModule;
  index: number;
  count: number;
  stride: number;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (from: number, to: number) => void;
  onMeasure: (height: number) => void;
}

/** 可拖动排序的模块行:整行按住上下拖动调整顺序 */
function ModuleRow({
  module,
  index,
  count,
  stride,
  onDragStart,
  onDragEnd,
  onMove,
  onMeasure,
}: RowProps) {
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
            Math.min(count - 1, index + Math.round(gesture.dy / stride)),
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
    [count, index, onDragEnd, onDragStart, onMove, stride, translateY],
  );

  return (
    <Animated.View
      style={[
        styles.row,
        dragging && styles.rowDragging,
        { transform: [{ translateY }] },
      ]}
      accessibilityRole="adjustable"
      accessibilityLabel={`拖动调整 ${module.title} 的顺序`}
      onLayout={(e) => onMeasure(e.nativeEvent.layout.height)}
      {...panResponder.panHandlers}
    >
      <View style={styles.iconWrap}>
        <Ionicons name={module.icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>{module.title}</Text>
        <Text style={styles.rowId}>{module.id}</Text>
      </View>
    </Animated.View>
  );
}

/** 管理模块界面:按住模块上下拖动调整顺序,顶部模块栏同步生效 */
export default function ModuleManagerScreen() {
  const { modules, moveModule } = useModuleOrder();
  const [dragging, setDragging] = useState(false);
  const [rowHeight, setRowHeight] = useState(68);

  const handleDragStart = useCallback(() => setDragging(true), []);
  const handleDragEnd = useCallback(() => setDragging(false), []);
  const handleMove = useCallback(
    (from: number, to: number) => moveModule(from, to),
    [moveModule],
  );
  const handleMeasure = useCallback((height: number) => {
    setRowHeight((prev) => (Math.abs(prev - height) > 0.5 ? height : prev));
  }, []);

  const stride = rowHeight + ROW_GAP;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.list}
      scrollEnabled={!dragging}
    >
      <Text style={styles.hint}>
        按住模块上下拖动即可调整顺序,顶部模块栏会同步更新并保存。
      </Text>
      {modules.map((module, index) => (
        <ModuleRow
          key={module.id}
          module={module}
          index={index}
          count={modules.length}
          stride={stride}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onMove={handleMove}
          onMeasure={handleMeasure}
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
    color: colors.textSecondary,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    ...shadow.card,
  },
  rowDragging: {
    zIndex: 10,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    ...shadow.raised,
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
});
