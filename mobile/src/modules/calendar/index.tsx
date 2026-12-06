import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BatchSelectionBar } from '@/components/BatchSelectionBar';
import { useTasks } from '@/data/tasks-context';
import { dateKeyOf, parseDateKey, spanBoundariesOn } from '@/data/tasks';
import { useModuleNav } from '@/modules/navigation';
import { colors, radius } from '@/theme';
import { DayTasksPanel } from './day-tasks-panel';
import { MonthGrid } from './month-grid';
import { WheelPickerModal } from './wheel-picker';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
// 滚轮候选年份:当年往前 50 年(组件内按当前年份生成,跨年后自动覆盖新年份)
const YEARS_BACK = 50;
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => `${i + 1}月`);

/** 日历模块主界面:顶部今天日期,年月切换栏,月历网格;点选日期后网格下方显示当日代办 */
export function CalendarScreen() {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-11
  // 进入模块时默认选中今天,直接展示当天任务
  const [selected, setSelected] = useState<Date | null>(() => new Date());
  const [pickerOpen, setPickerOpen] = useState(false);
  // 多选模式:null 表示未进入,Set 表示已选任务 id
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const { getTasks, getSpanTasks, deleteTasks } = useTasks();
  const { navVersion, peekNavTarget, clearNavTarget } = useModuleNav();
  const spanTasks = getSpanTasks();

  // 跨模块跳转:渲染期切换月份视图并选中目标日期,提交后清除目标
  const [appliedNavVersion, setAppliedNavVersion] = useState(-1);
  const navTarget = peekNavTarget();
  if (navTarget?.moduleId === 'calendar' && navVersion !== appliedNavVersion) {
    setAppliedNavVersion(navVersion);
    const date = parseDateKey(navTarget.dateKey);
    if (date) {
      setViewYear(date.getFullYear());
      setViewMonth(date.getMonth());
      setSelected(date);
    }
  }
  useEffect(() => {
    clearNavTarget();
  }, [navVersion, clearNavTarget]);

  // 年份候选与起始年按当前年份生成(模块加载当年固化会导致跨年后索引越界)
  const firstYear = today.getFullYear() - YEARS_BACK;
  const yearOptions = useMemo(
    () => Array.from({ length: YEARS_BACK + 1 }, (_, i) => `${firstYear + i}年`),
    [firstYear],
  );

  // 当前视图月份中有任务(或有长时任务起止)的日号,用于网格圆点标记
  const taskDays = useMemo(() => {
    const set = new Set<number>();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(viewYear, viewMonth, day);
      const hasDaily = getTasks(date).length > 0;
      const key = dateKeyOf(date);
      if (hasDaily || spanBoundariesOn(key, spanTasks).length > 0) {
        set.add(day);
      }
    }
    return set;
  }, [getTasks, spanTasks, viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  /** 回到今天:视图切回本月并选中今天 */
  const goToday = () => {
    const now = new Date();
    setSelectedIds(null);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelected(now);
  };

  /** 跳转到指定日期:同步月份视图并选中该日 */
  const jumpToDate = (date: Date) => {
    setSelectedIds(null);
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
    setSelected(date);
  };

  /** 是否同一天(忽略时分秒) */
  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  /** 点击日期:选中;再次点击同一日期取消选中;切日退出多选 */
  const handleSelectDay = (day: number) => {
    const picked = new Date(viewYear, viewMonth, day);
    setSelectedIds(null);
    if (selected && isSameDay(selected, picked)) {
      setSelected(null);
    } else {
      setSelected(picked);
    }
  };

  // 当前选中日期的任务:多选全选/计数用
  const selectedTasks = useMemo(
    () => (selected ? getTasks(selected) : []),
    [selected, getTasks],
  );

  /** 长按任务:进入多选并选中当前任务 */
  const enterSelection = (id: string) => {
    setSelectedIds(new Set([id]));
  };

  /** 多选模式下点按卡片:切换选中;取消最后一个后自动退出 */
  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next.size > 0 ? next : null;
    });
  };

  const deleteSelected = () => {
    if (!selectedIds) return;
    deleteTasks([...selectedIds]);
    setSelectedIds(null);
  };

  /** 某年某月的天数:JS Date 自动处理大小月与闰年 */
  const getDayCount = (yearIdx: number, monthIdx: number) =>
    new Date(firstYear + yearIdx, monthIdx + 1, 0).getDate();

  // 打开弹窗时三个滚轮定位到今天
  const todayYearIndex = today.getFullYear() - firstYear;
  const todayMonthIndex = today.getMonth();
  const todayDayIndex = today.getDate() - 1;

  // 视图不在本月或没选中今天时,显示「回到今天」
  const showGoToday =
    viewYear !== today.getFullYear() ||
    viewMonth !== today.getMonth() ||
    !selected ||
    !isSameDay(selected, today);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.container, selectedIds ? styles.containerSelecting : null]}
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.todayLabel}>今天</Text>
            <Text style={styles.today}>
              {today.getMonth() + 1}月{today.getDate()}日 星期{WEEKDAYS[today.getDay()]}
            </Text>
          </View>
          {showGoToday && (
            <Pressable
              onPress={goToday}
              hitSlop={6}
              accessibilityRole="button"
              style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
            >
              <Text style={styles.todayButtonText}>回到今天</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.monthSwitcher}>
          <Pressable
            onPress={goPrevMonth}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="上个月"
            style={({ pressed }) => [styles.arrowButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => setPickerOpen(true)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`选择日期,当前 ${viewYear}年${viewMonth + 1}月`}
            style={({ pressed }) => [styles.titleGroup, pressed && styles.pressed]}
          >
            <Text style={styles.monthTitle}>
              {viewYear}年{viewMonth + 1}月
            </Text>
          </Pressable>
          <Pressable
            onPress={goNextMonth}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="下个月"
            style={({ pressed }) => [styles.arrowButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        <MonthGrid
          year={viewYear}
          month={viewMonth}
          today={today}
          selected={selected}
          taskDays={taskDays}
          onSelectDay={handleSelectDay}
        />

        {selected && (
          <DayTasksPanel
            date={selected}
            onJumpToDate={jumpToDate}
            selectionMode={selectedIds !== null}
            selectedIds={selectedIds}
            onLongPressTask={enterSelection}
            onToggleSelectTask={toggleSelection}
          />
        )}

        <WheelPickerModal
          visible={pickerOpen}
          title="选择日期"
          yearOptions={yearOptions}
          monthOptions={MONTH_OPTIONS}
          getDayCount={getDayCount}
          yearValue={todayYearIndex}
          monthValue={todayMonthIndex}
          dayValue={todayDayIndex}
          onConfirm={(yearIdx, monthIdx, dayIdx) => {
            const y = firstYear + yearIdx;
            setSelectedIds(null);
            setViewYear(y);
            setViewMonth(monthIdx);
            setSelected(new Date(y, monthIdx, dayIdx + 1));
            setPickerOpen(false);
          }}
          onCancel={() => setPickerOpen(false)}
        />
      </ScrollView>

      {selectedIds ? (
        <BatchSelectionBar
          count={selectedIds.size}
          total={selectedTasks.length}
          allSelected={
            selectedTasks.length > 0 &&
            selectedTasks.every((task) => selectedIds.has(task.id))
          }
          onToggleSelectAll={() => {
            if (
              selectedTasks.length > 0 &&
              selectedTasks.every((task) => selectedIds.has(task.id))
            ) {
              setSelectedIds(null);
            } else {
              setSelectedIds(new Set(selectedTasks.map((task) => task.id)));
            }
          }}
          onDelete={deleteSelected}
          onCancel={() => setSelectedIds(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  /** 多选时给底部操作条留出空间,最后一条任务可以滚到操作条上方 */
  containerSelecting: {
    paddingBottom: 120,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerText: {
    gap: 2,
  },
  todayLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  today: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  todayButton: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  monthSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  arrowButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  pressed: {
    opacity: 0.6,
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
});
