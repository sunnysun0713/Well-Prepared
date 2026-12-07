import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';

/** 周一到周日的列头 */
const WEEK_HEADER = ['一', '二', '三', '四', '五', '六', '日'] as const;

interface Cursor {
  year: number;
  month: number;
}

function cursorOf(key: string): Cursor {
  const d = parseDateKey(key) ?? new Date();
  return { year: d.getFullYear(), month: d.getMonth() };
}

function shiftMonth(cursor: Cursor, delta: number): Cursor {
  const d = new Date(cursor.year, cursor.month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

interface Props {
  visible: boolean;
  /** 初始日期键 'YYYY-M-D' */
  initialKey: string;
  onCancel: () => void;
  onConfirm: (dateKey: string) => void;
}

/**
 * 月历式单日选择(规律计划向导用):
 * 用紧凑的月网格替代年月日滚轮,选起始日期更直观,也不占弹窗空间。
 */
export function MonthDatePickerModal({ visible, initialKey, onCancel, onConfirm }: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [cursor, setCursor] = useState<Cursor>(() => cursorOf(initialKey));
  const [selectedKey, setSelectedKey] = useState(initialKey);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setCursor(cursorOf(initialKey));
      setSelectedKey(initialKey);
    }
  }

  const dayCount = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const lead = (new Date(cursor.year, cursor.month, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= dayCount; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  const todayKey = dateKeyOf(new Date());

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View style={styles.card}>
          <Text style={styles.title}>选择起始日期</Text>

          <View style={styles.monthNav}>
            <Pressable
              onPress={() => setCursor((c) => shiftMonth(c, -1))}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="上一个月"
              style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={17} color={colors.textSecondary} />
            </Pressable>
            <Text style={styles.monthTitle}>
              {cursor.year} 年 {cursor.month + 1} 月
            </Text>
            <Pressable
              onPress={() => setCursor((c) => shiftMonth(c, 1))}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="下一个月"
              style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-forward" size={17} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.weekHeader}>
            {WEEK_HEADER.map((day) => (
              <Text key={day} style={styles.weekHeaderText}>
                {day}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {rows.map((row, rowIdx) => (
              <View key={`row-${rowIdx}`} style={styles.gridRow}>
                {row.map((day, colIdx) => {
                  if (day == null) {
                    return <View key={`blank-${colIdx}`} style={styles.dayCell} />;
                  }
                  const key = dateKeyOf(new Date(cursor.year, cursor.month, day));
                  const active = key === selectedKey;
                  const isToday = key === todayKey;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setSelectedKey(key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${cursor.month + 1}月${day}日`}
                      style={({ pressed }) => [
                        styles.dayCell,
                        styles.dayButton,
                        isToday && !active && styles.dayCellToday,
                        active && styles.dayCellActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.dayText, active && styles.dayTextActive]}>
                        {day}
                      </Text>
                      {isToday ? (
                        <View style={[styles.todayDot, active && styles.todayDotActive]} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => {
                setSelectedKey(todayKey);
                setCursor(cursorOf(todayKey));
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
            >
              <Text style={styles.todayButtonText}>今天</Text>
            </Pressable>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.cancelButton, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>取消</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(selectedKey)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.confirmButton, pressed && styles.pressed]}
            >
              <Text style={styles.confirmText}>确定</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
  },
  card: {
    width: '100%',
    maxWidth: 330,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingVertical: 14,
    paddingHorizontal: 14,
    ...shadow.card,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 4,
  },
  navButton: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  monthTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  weekHeader: {
    flexDirection: 'row',
    marginTop: 10,
    marginBottom: 2,
  },
  weekHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  grid: {
    gap: 2,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 2,
  },
  dayCell: {
    flex: 1,
    height: 38,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayButton: {
    backgroundColor: colors.bg,
  },
  dayCellToday: {
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  dayCellActive: {
    backgroundColor: colors.primary,
  },
  dayText: {
    fontSize: 13,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  dayTextActive: {
    color: colors.onPrimary,
    fontWeight: '700',
  },
  todayDot: {
    position: 'absolute',
    bottom: 4,
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  todayDotActive: {
    backgroundColor: colors.onPrimary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  todayButton: {
    paddingHorizontal: 10,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  todayButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  button: {
    flex: 1,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: colors.surfaceMuted,
  },
  confirmButton: {
    backgroundColor: colors.primary,
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  confirmText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.6,
  },
});
