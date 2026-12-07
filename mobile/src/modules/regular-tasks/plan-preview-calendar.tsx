import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dateKeyOf, parseDateKey } from '@/data/tasks';
import { colors, radius } from '@/theme';
import { buildPreviewSchedule, type PlanRequest, type PreviewDaySchedule } from './ai-plan';
import { formatDate, WEEKDAY_LABELS, WEEKDAY_ORDER } from './plan';

/** 参考复习统计页的色阶:深色为新学,浅色为复习 */
const NEW_COLOR = '#3D4DBF';
const REVIEW_COLOR = '#B4C1F3';
const REST_COLOR = '#E6E8EF';

interface MonthBlock {
  year: number;
  month: number;
  rows: (Date | null)[][];
  studyCount: number;
}

/** 把计划覆盖到的自然月拆成 7 列网格;补白用 null */
function buildMonthBlocks(
  request: PlanRequest,
  schedule: Map<string, PreviewDaySchedule>,
): MonthBlock[] {
  const start = parseDateKey(request.startDateKey) ?? new Date();
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.max(1, request.durationDays) - 1);
  const blocks: MonthBlock[] = [];
  let year = start.getFullYear();
  let month = start.getMonth();
  while (year < end.getFullYear() || (year === end.getFullYear() && month <= end.getMonth())) {
    const first = new Date(year, month, 1);
    const lead = (first.getDay() + 6) % 7;
    const dayCount = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
    let studyCount = 0;
    for (let d = 1; d <= dayCount; d += 1) {
      const date = new Date(year, month, d);
      cells.push(date);
      if (schedule.get(dateKeyOf(date))?.isStudy) studyCount += 1;
    }
    while (cells.length % 7 !== 0) cells.push(null);
    const rows: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    blocks.push({ year, month, rows, studyCount });
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return blocks;
}

interface Props {
  /** 向导里已填的策略 / 时间 / 范围 */
  request: PlanRequest;
  selectedKey: string;
  onSelect: (dateKey: string) => void;
}

/**
 * 最后确认页的日历预览:
 * 每天用一根「新学 + 复习」双色小柱状条表示任务量(参考复习统计的每日柱状图),
 * 起始 / 结束日加「起」「终」角标,新一轮首日加圆点;点某天在下方看当天安排。
 */
export function PlanPreviewCalendar({ request, selectedKey, onSelect }: Props) {
  const schedule = buildPreviewSchedule(request);
  const days = [...schedule.values()];
  if (days.length === 0) return null;
  const firstDay = days[0];
  const lastDay = days[days.length - 1];
  const active = schedule.get(selectedKey) ?? firstDay;
  const blocks = buildMonthBlocks(request, schedule);

  return (
    <View style={styles.wrap}>
      <View style={styles.calendarCard}>
        {blocks.map((block) => (
          <View key={`${block.year}-${block.month}`} style={styles.monthBlock}>
            <View style={styles.monthHeader}>
              <Text style={styles.monthTitle}>
                {block.year} 年 {block.month + 1} 月
              </Text>
              <Text style={styles.monthHint}>{block.studyCount} 个学习日</Text>
            </View>
            <View style={styles.weekHeader}>
              {WEEKDAY_ORDER.map((dow) => (
                <Text key={dow} style={styles.weekHeaderText}>
                  {WEEKDAY_LABELS[dow]}
                </Text>
              ))}
            </View>
            {block.rows.map((row, rowIdx) => (
              <View key={`row-${rowIdx}`} style={styles.weekRow}>
                {row.map((date, colIdx) => {
                  if (!date) return <View key={`blank-${colIdx}`} style={styles.dayCell} />;
                  const key = dateKeyOf(date);
                  const item = schedule.get(key);
                  const isSelected = key === active.dateKey;
                  const isBoundary = item?.isStart || item?.isEnd;
                  const totalHeight = item
                    ? Math.min(24, 6 + item.totalGroups * 3.5)
                    : 0;
                  const newHeight =
                    item && item.totalGroups > 0
                      ? (totalHeight * item.newGroups) / item.totalGroups
                      : 0;
                  return (
                    <Pressable
                      key={key}
                      onPress={item ? () => onSelect(key) : undefined}
                      disabled={!item}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`${date.getMonth() + 1}月${date.getDate()}日${
                        item ? `,${item.shortText}` : ',不在计划内'
                      }`}
                      style={({ pressed }) => [
                        styles.dayCell,
                        item && (item.isStudy ? styles.dayCellStudy : styles.dayCellRest),
                        isBoundary && styles.dayCellBoundary,
                        isSelected && styles.dayCellSelected,
                        pressed && item && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNum,
                          !item && styles.dayNumOutside,
                          isBoundary && styles.dayNumBoundary,
                        ]}
                      >
                        {date.getDate()}
                      </Text>
                      {item ? (
                        <>
                          {item.isStudy ? (
                            <View style={styles.barArea}>
                              <View
                                style={[
                                  styles.barSegment,
                                  { height: newHeight, backgroundColor: NEW_COLOR },
                                ]}
                              />
                              <View
                                style={[
                                  styles.barSegment,
                                  {
                                    height: totalHeight - newHeight,
                                    backgroundColor: REVIEW_COLOR,
                                  },
                                ]}
                              />
                            </View>
                          ) : (
                            <View style={styles.restMark} />
                          )}
                          <Text style={styles.dayShort} numberOfLines={1}>
                            {item.isStudy ? `${item.newGroups}+${item.reviewGroups}` : '休'}
                          </Text>
                          {item.isRoundStart ? <View style={styles.roundDot} /> : null}
                        </>
                      ) : null}
                      {item?.isStart ? (
                        <View style={styles.boundaryBadge}>
                          <Text style={styles.boundaryBadgeText}>起</Text>
                        </View>
                      ) : null}
                      {item?.isEnd ? (
                        <View style={[styles.boundaryBadge, styles.boundaryBadgeEnd]}>
                          <Text style={styles.boundaryBadgeText}>终</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ))}

        <View style={styles.legendRow}>
          <Legend color={NEW_COLOR} label="新学" />
          <Legend color={REVIEW_COLOR} label="复习" />
          <Legend color={REST_COLOR} label="休息" />
          <View style={styles.legendItem}>
            <View style={styles.roundDotLegend} />
            <Text style={styles.legendText}>新一轮</Text>
          </View>
        </View>
        <View style={styles.boundaryRow}>
          <Text style={styles.boundaryCaption}>起 {formatDate(firstDay.date)}</Text>
          <Text style={styles.boundaryCaption}>终 {formatDate(lastDay.date)}</Text>
          <Text style={styles.boundaryCaption}>共 {request.durationDays} 天</Text>
        </View>
      </View>

      <View style={styles.detailCard}>
        <View style={styles.detailHeader}>
          <Text style={styles.detailDate}>
            {formatDate(active.date)} 周{WEEKDAY_LABELS[active.date.getDay()]}
          </Text>
          <Text style={styles.detailTag}>
            {active.isStart
              ? '起始日'
              : active.isEnd
                ? '结束日'
                : `第 ${active.planDayOffset} 天`}
          </Text>
        </View>
        <Text style={styles.detailText}>{active.detailText}</Text>
        {active.isStudy ? (
          <Text style={styles.detailMeta}>
            第 {active.studyIndex} 个学习日 · 当天 {active.totalGroups} 组
            {active.roundIndex ? ` · 第 ${active.roundIndex} 轮${active.isRoundStart ? '开始' : ''}` : ''}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  calendarCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: 10,
    gap: 10,
  },
  monthBlock: {
    gap: 3,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  monthTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  monthHint: {
    fontSize: 10,
    color: colors.textMuted,
  },
  weekHeader: {
    flexDirection: 'row',
    gap: 3,
  },
  weekHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 3,
  },
  dayCell: {
    flex: 1,
    height: 58,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 3,
    backgroundColor: 'transparent',
  },
  dayCellStudy: {
    backgroundColor: '#F5F6FF',
  },
  dayCellRest: {
    backgroundColor: colors.surfaceMuted,
  },
  dayCellBoundary: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  dayCellSelected: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: '#E9ECFF',
  },
  dayNum: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  dayNumOutside: {
    color: '#C9CDD8',
    fontWeight: '400',
  },
  dayNumBoundary: {
    color: colors.primary,
    fontWeight: '700',
  },
  barArea: {
    height: 24,
    width: 14,
    marginTop: 2,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barSegment: {
    width: 12,
    borderRadius: 2,
  },
  restMark: {
    width: 12,
    height: 12,
    marginTop: 8,
    borderRadius: 6,
    backgroundColor: REST_COLOR,
  },
  dayShort: {
    marginTop: 1,
    fontSize: 9,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  roundDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: NEW_COLOR,
  },
  boundaryBadge: {
    position: 'absolute',
    top: 2,
    left: 2,
    paddingHorizontal: 3,
    height: 13,
    borderRadius: 4,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boundaryBadgeEnd: {
    backgroundColor: colors.textSecondary,
  },
  boundaryBadgeText: {
    fontSize: 8,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendSwatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  roundDotLegend: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: NEW_COLOR,
  },
  legendText: {
    fontSize: 10,
    color: colors.textSecondary,
  },
  boundaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  boundaryCaption: {
    fontSize: 10,
    color: colors.textMuted,
  },
  detailCard: {
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 4,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  detailDate: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  detailTag: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.primary,
  },
  detailText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  detailMeta: {
    fontSize: 10,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.6,
  },
});
