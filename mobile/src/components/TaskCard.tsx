import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { parseDateKey, type Task } from '@/data/tasks';
import { useTasks } from '@/data/tasks-context';
import { colors, radius, shadow } from '@/theme';
import { AddTaskModal } from './AddTaskModal';
import { TimeRangeModal } from './TimeRangeModal';

interface Props {
  task: Task;
  /** 时间已过,整卡弱化显示 */
  past: boolean;
  /** 与同日其它任务时间重复:起始时间标红提示 */
  timeConflict?: boolean;
  /** 跳转到指定日期(派生任务的开始↔结束快捷入口) */
  onJumpToDate?: (date: Date) => void;
  /** 多选模式:整卡点击切换选中,隐藏右侧操作 */
  selectionMode?: boolean;
  /** 多选模式下是否已选中 */
  selected?: boolean;
  /** 长按任务卡进入多选 */
  onLongPress?: () => void;
  /** 多选模式下点击任务卡切换选中 */
  onToggleSelect?: () => void;
}

/** 任务卡片:左侧时间列(点按改时间)+ 标题/备注 + 提醒标记 + 跳转/设置/收藏 */
export function TaskCard({
  task,
  past,
  timeConflict,
  onJumpToDate,
  selectionMode = false,
  selected = false,
  onLongPress,
  onToggleSelect,
}: Props) {
  const { updateTask, getTaskById } = useTasks();
  const [addOpen, setAddOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  // 长按后松手可能再触发一次 onPress,用标记吞掉这次点击
  const longPressRef = useRef(false);

  const handleLongPress = () => {
    if (!onLongPress || longPressRef.current) return;
    longPressRef.current = true;
    onLongPress();
    // 若系统没有补发 onPress,超时后自动复位,避免下一次点击被误吞
    setTimeout(() => {
      longPressRef.current = false;
    }, 700);
  };

  const runAction = (action: () => void) => {
    if (longPressRef.current) {
      longPressRef.current = false;
      return;
    }
    action();
  };
  const hasTime = Boolean(task.startTime || task.endTime);
  const hasAlarm = task.remindAdvanceMinutes != null;
  const hasSms = task.smsRemindAdvanceMinutes != null;
  // 长时任务派生的开始/结束任务:设置入口指向所属长时任务,而不是派生出来的短时任务
  const spanParent = task.parentId ? getTaskById(task.parentId) : null;
  const derived = Boolean(spanParent && task.spanRole);
  const editTask = spanParent ?? task;
  // 派生任务没有自己的备注时沿用长时任务的备注(旧存档的派生任务也能显示)
  const displayNote = task.note ?? spanParent?.note;
  // 开始任务跳到结束日,结束任务跳到开始日
  const jumpDate =
    spanParent && task.spanRole
      ? parseDateKey(
          (task.spanRole === 'start' ? spanParent.endDateKey : spanParent.startDateKey) ?? '',
        )
      : null;

  return (
    <Pressable
      onLongPress={handleLongPress}
      delayLongPress={400}
      style={({ pressed }) => [
        styles.card,
        task.favorite && styles.cardFavorite,
        past && styles.past,
        selectionMode && selected && styles.cardSelected,
        pressed && !selectionMode && styles.cardPressed,
      ]}
    >
      <Pressable
        onPress={() =>
          runAction(() => (derived ? setAddOpen(true) : setTimeOpen(true)))
        }
        onLongPress={handleLongPress}
        delayLongPress={400}
        disabled={selectionMode}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={
          derived
            ? `编辑长时任务,当前 ${task.startTime || '未设'} 至 ${task.endTime || '未设'}`
            : hasTime
              ? `修改时间,当前 ${task.startTime || '未设'} 至 ${task.endTime || '未设'}`
              : '无具体时间,点击设置'
        }
        style={({ pressed }) => [styles.timeCol, pressed && styles.pressed]}
      >
        {hasTime ? (
          <>
            <Text style={[styles.time, timeConflict && styles.timeConflict]}>
              {task.startTime || '—'}
            </Text>
            <Text style={styles.timeEnd}>{task.endTime || '—'}</Text>
          </>
        ) : (
          <View style={styles.timeAllDayBox}>
            <Text style={styles.timeAllDay}>全天</Text>
          </View>
        )}
      </Pressable>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>
            {task.title}
          </Text>
          {task.spanRange ? (
            <Text style={styles.spanRange} numberOfLines={1}>
              ({task.spanRange})
            </Text>
          ) : null}
        </View>
        {displayNote ? (
          <Text style={styles.note} numberOfLines={2}>
            {displayNote}
          </Text>
        ) : null}
        {(hasAlarm || hasSms) && (
          <View style={styles.badges}>
            {hasAlarm && (
              <View style={styles.badge}>
                <Ionicons name="alarm-outline" size={12} color={colors.primary} />
                <Text style={styles.badgeText}>闹钟</Text>
              </View>
            )}
            {hasSms && (
              <View style={styles.badge}>
                <Ionicons name="mail" size={11} color={colors.primary} />
                <Text style={styles.badgeText}>短信</Text>
              </View>
            )}
          </View>
        )}
      </View>

      {selectionMode ? (
        <View style={styles.checkSlot}>
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={24}
            color={selected ? colors.primary : colors.borderStrong}
          />
        </View>
      ) : (
        <View style={styles.actions}>
          {jumpDate && onJumpToDate ? (
            <Pressable
              onPress={() => runAction(() => onJumpToDate(jumpDate))}
              onLongPress={handleLongPress}
              delayLongPress={400}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={task.spanRole === 'start' ? '跳转到结束日' : '跳转到开始日'}
              style={({ pressed }) => [styles.jumpButton, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons
                name={task.spanRole === 'start' ? 'arrow-right-bold' : 'arrow-left-bold'}
                size={14}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => runAction(() => setAddOpen(true))}
            onLongPress={handleLongPress}
            delayLongPress={400}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="任务设置"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="options-outline" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable
            onPress={() => runAction(() => updateTask(task.id, { favorite: !task.favorite }))}
            onLongPress={handleLongPress}
            delayLongPress={400}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={task.favorite ? '取消收藏' : '收藏为紧急任务'}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons
              name={task.favorite ? 'star' : 'star-outline'}
              size={19}
              color={task.favorite ? colors.warning : colors.borderStrong}
            />
          </Pressable>
        </View>
      )}

      {selectionMode ? (
        <Pressable
          style={styles.selectionOverlay}
          onPress={onToggleSelect}
          accessibilityRole="button"
          accessibilityLabel={selected ? '取消选择' : '选择任务'}
        />
      ) : null}

      <TimeRangeModal
        visible={timeOpen}
        subtitle={task.title}
        initialStart={task.startTime || task.savedStartTime || '09:00'}
        initialEnd={task.endTime || task.savedEndTime || '09:30'}
        isAllDay={!hasTime}
        onAllDay={() => {
          if (hasTime) {
            updateTask(task.id, {
              startTime: '',
              endTime: '',
              savedStartTime: task.startTime || task.savedStartTime || '09:00',
              savedEndTime: task.endTime || task.savedEndTime || '09:30',
              remindAdvanceMinutes: undefined,
              remindSound: undefined,
              smsRemindAdvanceMinutes: undefined,
              smsRemindSound: undefined,
            });
          } else {
            const restoredStart = task.savedStartTime || '09:00';
            const restoredEnd = task.savedEndTime || '09:30';
            updateTask(task.id, {
              startTime: restoredStart,
              endTime: restoredEnd,
              savedStartTime: restoredStart,
              savedEndTime: restoredEnd,
            });
          }
          setTimeOpen(false);
        }}
        onCancel={() => setTimeOpen(false)}
        onConfirm={(start, end) => {
          updateTask(task.id, {
            startTime: start,
            endTime: end,
            savedStartTime: start,
            savedEndTime: end,
          });
          setTimeOpen(false);
        }}
      />
      <AddTaskModal visible={addOpen} editTask={editTask} onClose={() => setAddOpen(false)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 12,
    ...shadow.card,
  },
  cardFavorite: {
    borderColor: colors.warningBorder,
    backgroundColor: '#FFFDF7',
  },
  past: {
    opacity: 0.5,
  },
  /** 多选模式下已选中的卡片 */
  cardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    opacity: 1,
  },
  /** 整卡点按反馈:比图标按钮更轻 */
  cardPressed: {
    opacity: 0.85,
  },
  /** 多选模式下右侧勾选圈(替代设置/收藏按钮) */
  checkSlot: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 多选模式的整卡点击层:盖住内部按钮,避免误触编辑/收藏 */
  selectionOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.lg,
    zIndex: 2,
  },
  timeCol: {
    minWidth: 52,
    paddingVertical: 4,
    paddingRight: 12,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    gap: 2,
  },
  time: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  timeEnd: {
    fontSize: 12,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  /** 时间重复的任务:起始时间标红提示 */
  timeConflict: {
    color: colors.danger,
  },
  /** 无具体时间任务的日期列占位:与两行起止时间同高,文字左侧与时间对齐 */
  timeAllDayBox: {
    height: 38,
    paddingLeft: 2,
    justifyContent: 'center',
  },
  timeAllDay: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  body: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 4,
  },
  title: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  spanRange: {
    flexShrink: 0,
    fontSize: 10,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  badges: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 20,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.primary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 跳转按钮:纯箭头,无外框(比设置按钮视觉上小一圈) */
  jumpButton: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.55,
  },
});
