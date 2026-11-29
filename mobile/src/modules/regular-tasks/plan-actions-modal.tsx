import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { parseDateKey } from '@/data/tasks';
import { colors, radius, shadow } from '@/theme';
import {
  completedUnits,
  formatDate,
  planEndDate,
  progressRatio,
  totalUnits,
  weekdayText,
} from './plan';
import type { RegularPlan } from './types';

interface Props {
  visible: boolean;
  plan: RegularPlan | null;
  onClose: () => void;
  onDelete: (planId: string) => void;
  /** 手动重新设置计划 */
  onManualReset: () => void;
  /** AI 重新规划 */
  onAiReset: () => void;
}

/** 计划设置:重新设置计划、查看计划信息并删除计划(两步确认) */
export function PlanActionsModal({
  visible,
  plan,
  onClose,
  onDelete,
  onManualReset,
  onAiReset,
}: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) setConfirmDelete(false);
  }

  if (!plan) return null;
  const start = parseDateKey(plan.startDateKey);
  const end = planEndDate(plan);
  const percent = Math.round(progressRatio(plan) * 100);
  const done = completedUnits(plan);
  const total = totalUnits(plan);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title} numberOfLines={1}>
            {plan.title}
          </Text>

          <View style={styles.infoList}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>周期</Text>
              <Text style={styles.infoValue}>
                {start ? formatDate(start) : plan.startDateKey} →{' '}
                {end ? formatDate(end) : '—'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>学习日</Text>
              <Text style={styles.infoValue}>{weekdayText(plan.weekdays)}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>每天时长</Text>
              <Text style={styles.infoValue}>
                {plan.dailyMinutes != null ? `约 ${plan.dailyMinutes} 分钟` : '未设置'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>每日任务</Text>
              <Text style={styles.infoValue}>
                {plan.groups.map((g) => `${g.label} ×${g.dailyAmount} 组`).join(' · ')}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>总进度</Text>
              <Text style={styles.infoValue}>
                {done} / {total} {plan.unitLabel}({percent}%)
              </Text>
            </View>
          </View>

          {/* 重新设置计划:手动填写 / AI 规划,打卡记录保留 */}
          <View style={styles.resetSection}>
            <Text style={styles.resetTitle}>重新设置计划</Text>
            <View style={styles.resetRow}>
              <Pressable
                onPress={onManualReset}
                accessibilityRole="button"
                accessibilityLabel="手动设置计划"
                style={({ pressed }) => [
                  styles.resetButton,
                  styles.resetManual,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="create-outline" size={16} color={colors.primary} />
                <Text style={styles.resetManualText}>手动设置</Text>
              </Pressable>
              <Pressable
                onPress={onAiReset}
                accessibilityRole="button"
                accessibilityLabel="AI 重新规划"
                style={({ pressed }) => [
                  styles.resetButton,
                  styles.resetAi,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="sparkles" size={16} color={colors.onPrimary} />
                <Text style={styles.resetAiText}>AI 规划</Text>
              </Pressable>
            </View>
            <Text style={styles.resetHint}>已有打卡记录会保留</Text>
          </View>

          {confirmDelete ? (
            <View style={styles.confirmRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.cancelButton,
                  pressed && styles.pressed,
                ]}
                onPress={() => setConfirmDelete(false)}
              >
                <Text style={styles.cancelText}>取消</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.dangerButton,
                  pressed && styles.pressed,
                ]}
                onPress={() => {
                  onDelete(plan.id);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel="确认删除计划"
              >
                <Text style={styles.dangerText}>确认删除</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
              onPress={() => setConfirmDelete(true)}
              accessibilityRole="button"
            >
              <Ionicons name="trash-outline" size={15} color={colors.danger} />
              <Text style={styles.deleteText}>删除计划</Text>
            </Pressable>
          )}

          <Pressable style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>关闭</Text>
          </Pressable>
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
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 14,
    ...shadow.card,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  infoList: {
    marginTop: 12,
    gap: 6,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  infoLabel: {
    width: 60,
    fontSize: 12,
    color: colors.textMuted,
  },
  infoValue: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  resetSection: {
    marginTop: 12,
    gap: 8,
  },
  resetTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  resetRow: {
    flexDirection: 'row',
    gap: 10,
  },
  resetButton: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  resetManual: {
    backgroundColor: colors.primarySoft,
  },
  resetManualText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  resetAi: {
    backgroundColor: colors.primary,
  },
  resetAiText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  resetHint: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
  },
  deleteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 40,
    marginTop: 12,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  button: {
    flex: 1,
    height: 38,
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
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  dangerText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  closeButton: {
    marginTop: 12,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.6,
  },
});
