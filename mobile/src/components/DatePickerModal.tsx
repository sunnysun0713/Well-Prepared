import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import { WheelPicker } from './WheelPicker';

const ACCENT = '#4F46E5';
const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}月`);
const MIN_YEARS_BEFORE = 2;
const MAX_YEARS_AFTER = 20;

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

interface Props {
  visible: boolean;
  subtitle?: string;
  /** 初始日期键 'YYYY-M-D' */
  initialKey: string;
  onCancel: () => void;
  onConfirm: (dateKey: string) => void;
}

/** 单日日期选择:年月日三个滚轮,短时任务改期用 */
export function DatePickerModal({ visible, subtitle, initialKey, onCancel, onConfirm }: Props) {
  const today = new Date();
  const [prevVisible, setPrevVisible] = useState(visible);
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [day, setDay] = useState(today.getDate());

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      const d = parseDateKey(initialKey) ?? today;
      setYear(d.getFullYear());
      setMonth(d.getMonth());
      setDay(d.getDate());
    }
  }

  // 年份范围按「今天」和打开时的初始日期固定,滚动过程中不变化
  const initialYear = (parseDateKey(initialKey) ?? today).getFullYear();
  const minYear = Math.min(today.getFullYear() - MIN_YEARS_BEFORE, initialYear);
  const maxYear = Math.max(today.getFullYear() + MAX_YEARS_AFTER, initialYear);
  const years = useMemo(
    () => Array.from({ length: maxYear - minYear + 1 }, (_, i) => `${minYear + i}年`),
    [minYear, maxYear],
  );

  const days = daysInMonth(year, month);
  const dayIdx = Math.min(day - 1, days - 1);
  const dayOptions = useMemo(() => Array.from({ length: days }, (_, i) => `${i + 1}日`), [days]);
  const date = new Date(year, month, dayIdx + 1);

  // 滚轮回调用 useCallback 保持引用稳定;否则快速滚动时每次选中都会重建全部滚轮项,造成抽搐
  const changeYear = useCallback(
    (i: number) => {
      const y = minYear + i;
      setYear(y);
      setDay((d) => Math.min(d, daysInMonth(y, month)));
    },
    [minYear, month, setYear, setDay],
  );
  const changeMonth = useCallback(
    (i: number) => {
      setMonth(i);
      setDay((d) => Math.min(d, daysInMonth(year, i)));
    },
    [year, setMonth, setDay],
  );
  const changeDay = useCallback((i: number) => setDay(i + 1), [setDay]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>选择日期</Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>日期</Text>
              <Text style={styles.sectionDate} numberOfLines={1}>
                {date.getFullYear()}年{date.getMonth() + 1}月{date.getDate()}日
              </Text>
            </View>
            <View style={styles.wheelsRow}>
              <WheelPicker
                key={`${visible}-year`}
                options={years}
                value={year - minYear}
                onChange={changeYear}
                width={70}
                itemHeight={30}
                visibleCount={3}
              />
              <WheelPicker
                key={`${visible}-month`}
                options={MONTHS}
                value={month}
                onChange={changeMonth}
                width={52}
                itemHeight={30}
                visibleCount={3}
              />
              <WheelPicker
                key={`${visible}-day`}
                options={dayOptions}
                value={dayIdx}
                onChange={changeDay}
                width={52}
                itemHeight={30}
                visibleCount={3}
              />
            </View>
          </View>

          <Text style={styles.hint}>上下滑动选择年月日</Text>

          <View style={styles.actions}>
            <Pressable style={[styles.button, styles.cancelButton]} onPress={onCancel}>
              <Text style={styles.cancelText}>取消</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.confirmButton]}
              onPress={() => onConfirm(dateKeyOf(date))}
            >
              <Text style={styles.confirmText}>保存</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: 300,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D1D5DB',
    paddingVertical: 16,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1F2937',
  },
  subtitle: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 3,
    maxWidth: '90%',
  },
  section: {
    alignSelf: 'stretch',
    alignItems: 'center',
    marginTop: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    paddingHorizontal: 6,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B7280',
  },
  sectionDate: {
    fontSize: 13,
    fontWeight: '700',
    color: ACCENT,
    fontVariant: ['tabular-nums'],
  },
  wheelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    marginTop: 2,
  },
  hint: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 10,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
    alignSelf: 'stretch',
  },
  button: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: '#F3F4F6',
  },
  confirmButton: {
    backgroundColor: ACCENT,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
  },
});
