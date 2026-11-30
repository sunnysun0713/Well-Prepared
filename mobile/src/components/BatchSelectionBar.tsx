import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow } from '@/theme';

interface Props {
  /** 已选任务数 */
  count: number;
  /** 当前列表任务总数 */
  total: number;
  /** 当前列表是否已全部选中 */
  allSelected: boolean;
  onToggleSelectAll: () => void;
  onDelete: () => void;
  onCancel: () => void;
}

/** 多选模式底部操作条:取消 / 已选数量 / 全选 / 删除(删除前二次确认) */
export function BatchSelectionBar({
  count,
  total,
  allSelected,
  onToggleSelectAll,
  onDelete,
  onCancel,
}: Props) {
  const insets = useSafeAreaInsets();
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <View
        style={[styles.wrap, { paddingBottom: 12 + insets.bottom }]}
        pointerEvents="box-none"
      >
        <View style={[styles.bar, styles.confirmBar]}>
          <Text style={styles.confirmText}>
            确定删除选中的 {count} 项任务？删除后不可恢复
          </Text>
          <View style={styles.confirmActions}>
            <Pressable
              style={({ pressed }) => [
                styles.smallButton,
                styles.cancelButton,
                pressed && styles.pressed,
              ]}
              onPress={() => setConfirming(false)}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>取消</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.smallButton,
                styles.dangerButton,
                pressed && styles.pressed,
              ]}
              onPress={onDelete}
              accessibilityRole="button"
            >
              <Text style={styles.dangerText}>删除</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.wrap, { paddingBottom: 12 + insets.bottom }]}
      pointerEvents="box-none"
    >
      <View style={styles.bar}>
        <Pressable
          onPress={onCancel}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="退出多选"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={20} color={colors.textSecondary} />
        </Pressable>
        <Text style={styles.countText}>
          已选 {count} / {total} 项
        </Text>
        <Pressable
          onPress={onToggleSelectAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={allSelected ? '取消全选' : '全选'}
          style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}
        >
          <Text style={styles.selectAllText}>{allSelected ? '取消全选' : '全选'}</Text>
        </Pressable>
        <Pressable
          onPress={() => setConfirming(true)}
          disabled={count === 0}
          accessibilityRole="button"
          accessibilityLabel="删除选中的任务"
          style={({ pressed }) => [
            styles.deleteButton,
            count === 0 && styles.disabled,
            pressed && count > 0 && styles.pressed,
          ]}
        >
          <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
          <Text style={styles.deleteText}>删除</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
    zIndex: 20,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow.card,
  },
  confirmBar: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 12,
    paddingVertical: 14,
  },
  confirmText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  textAction: {
    height: 32,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  smallButton: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: colors.surfaceMuted,
  },
  dangerButton: {
    backgroundColor: colors.danger,
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dangerText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
