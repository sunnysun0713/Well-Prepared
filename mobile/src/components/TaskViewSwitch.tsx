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
  /** 当日有未看过的长时任务起止时,在「长时任务」一侧右上角显示红点 */
  notice?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** 每日任务 / 日历当日面板的「当日任务 / 长时任务」左右切换 */
export function TaskViewSwitch({ value, onChange, notice = false, style }: Props) {
  const options: readonly SegmentedOption<TaskView>[] = notice
    ? OPTIONS.map((option) =>
        option.value === 'span' ? { ...option, dot: true } : option,
      )
    : OPTIONS;
  return (
    <SegmentedSwitch compact value={value} options={options} onChange={onChange} style={style} />
  );
}
