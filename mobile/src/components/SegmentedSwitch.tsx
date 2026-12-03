import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: IoniconName;
}

interface Props<T extends string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * 左右分段切换按钮:两个等宽选项,选中项实心主色 + 白字,未选中灰字。
 * 用于新增任务的短时/长时切换,以及每日任务/日历的当日/长时视图切换。
 */
export function SegmentedSwitch<T extends string>({
  value,
  options,
  onChange,
  style,
}: Props<T>) {
  return (
    <View style={[styles.track, style]}>
      {options.map((item) => {
        const active = item.value === value;
        return (
          <Pressable
            key={item.value}
            onPress={() => onChange(item.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
            style={({ pressed }) => [
              styles.item,
              active && styles.itemActive,
              pressed && !active && styles.itemPressed,
            ]}
          >
            {item.icon ? (
              <Ionicons
                name={item.icon}
                size={14}
                color={active ? colors.onPrimary : colors.textSecondary}
              />
            ) : null}
            <Text style={[styles.text, active && styles.textActive]}>{item.label}</Text>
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
  item: {
    flex: 1,
    height: 34,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  itemActive: {
    backgroundColor: colors.primary,
    boxShadow: '0 2px 5px rgba(79, 70, 229, 0.35)',
  },
  itemPressed: {
    opacity: 0.75,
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
