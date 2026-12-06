import type { StyleProp, ViewStyle } from 'react-native';
import { SegmentedSwitch, type SegmentedOption } from './SegmentedSwitch';

export type TaskView = 'day' | 'span';

const OPTIONS: readonly SegmentedOption<TaskView>[] = [
  { value: 'day', label: '当日任务', icon: 'time-outline' },
  { value: 'span', label: '长时任务', icon: 'calendar-outline' },
];

interface Props {
  value: TaskView;
  onChange: (value: TaskView) => void;
  style?: StyleProp<ViewStyle>;
}

/** 每日任务 / 日历当日面板的「当日任务 / 长时任务」左右切换 */
export function TaskViewSwitch({ value, onChange, style }: Props) {
  return (
    <SegmentedSwitch
      compact
      value={value}
      options={OPTIONS}
      onChange={onChange}
      style={style}
    />
  );
}
