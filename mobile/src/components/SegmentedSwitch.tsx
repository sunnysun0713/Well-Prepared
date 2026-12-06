import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: IoniconName;
  /** 右上角红点提醒(如当日有未看过的长时任务起止) */
  dot?: boolean;
}

interface Props<T extends string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** 是否撑满可用宽度;默认按内容自适应,放在标题行里不占整行 */
  fill?: boolean;
  /** 更紧凑的尺寸:用于每日任务 / 日历标题行,比「新增」按钮略大 */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * 左右分段切换按钮:选中项实心主色 + 白字,未选中灰字。
 * 用于新增任务的短时/长时切换,以及每日任务/日历的当日/长时视图切换。
 */
export function SegmentedSwitch<T extends string>({
  value,
  options,
  onChange,
  fill = false,
  compact = false,
  style,
}: Props<T>) {
  return (
    <View style={[styles.track, compact && styles.trackCompact, style]}>
      {options.map((item) => {
        const active = item.value === value;
        return (
          <Pressable
            key={item.value}
            onPress={() => onChange(item.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${item.label}${item.dot ? ',有新提醒' : ''}`}
            style={({ pressed }) => [
              styles.item,
              compact && styles.itemCompact,
              fill && styles.itemFill,
              active && styles.itemActive,
              pressed && !active && styles.itemPressed,
            ]}
          >
            {item.icon ? (
              <Ionicons
                name={item.icon}
                size={compact ? 13 : 14}
                color={active ? colors.onPrimary : colors.textSecondary}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[styles.text, active && styles.textActive]}
            >
              {item.label}
            </Text>
            {item.dot ? <View style={styles.itemDot} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: '#EEF0F6',
    borderRadius: radius.pill,
    padding: 3,
    gap: 3,
  },
  /** 紧凑尺寸整体高 38,比日历「新增」(30) 大一档 */
  trackCompact: {
    gap: 2,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    gap: 5,
  },
  itemCompact: {
    height: 32,
    paddingHorizontal: 10,
    gap: 4,
  },
  itemFill: {
    flex: 1,
    paddingHorizontal: 0,
  },
  itemActive: {
    backgroundColor: colors.primary,
    boxShadow: '0 2px 5px rgba(79, 70, 229, 0.35)',
  },
  itemPressed: {
    opacity: 0.75,
  },
  /** 胶囊某一侧右上角的红点提醒 */
  itemDot: {
    position: 'absolute',
    top: 2,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
  text: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  textActive: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
});
