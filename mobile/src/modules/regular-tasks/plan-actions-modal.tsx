import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAiSettings } from '@/ai/settings';
import { colors, radius, shadow } from '@/theme';
import { modifyPlanWithAi } from './ai-plan';
import { useRegularPlans } from './store';
import type { RegularPlan } from './types';

interface Props {
  visible: boolean;
  plan: RegularPlan | null;
  onClose: () => void;
  onDelete: (planId: string) => void;
}

/** 计划设置:给 AI 提要求让它修改计划,或删除计划(两步确认) */
export function PlanActionsModal({ visible, plan, onClose, onDelete }: Props) {
  const { updatePlan } = useRegularPlans();
  const { settings } = useAiSettings();
  const [prevVisible, setPrevVisible] = useState(visible);
  const [requirement, setRequirement] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [modifying, setModifying] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setRequirement('');
      setConfirmDelete(false);
      setModifying(false);
      setError('');
    }
  }

  if (!plan) return null;

  const close = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setModifying(false);
    onClose();
  };

  /** 把用户要求交给 AI,在原计划基础上修改并保留打卡记录 */
  const modify = async () => {
    if (modifying) return;
    const text = requirement.trim();
    if (!text) {
      setError('请先写下想让 AI 怎么修改计划');
      return;
    }
    const apiKey = settings.apiKeys[settings.providerId] ?? '';
    if (!apiKey) {
      setError('请先在规律任务页右上角的 AI 设置中填写 API Key');
      return;
    }
    setError('');
    setModifying(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const next = await modifyPlanWithAi(
        plan,
        text,
        settings.providerId,
        settings.customModel,
        apiKey,
        controller.signal,
      );
      updatePlan(next);
      close();
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'AI 修改失败,请重试');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setModifying(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title} numberOfLines={1}>
              {plan.title}
            </Text>

            <TextInput
              value={requirement}
              onChangeText={(value) => {
                setRequirement(value);
                if (error) setError('');
              }}
              style={styles.requirementInput}
              placeholder="给 AI 提要求,让它帮你修改计划"
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              maxLength={200}
              editable={!modifying}
              accessibilityLabel="给 AI 的修改要求"
            />

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Pressable
              onPress={() => void modify()}
              disabled={modifying}
              accessibilityRole="button"
              accessibilityLabel={modifying ? 'AI 正在修改计划' : '修改计划'}
              style={({ pressed }) => [
                styles.modifyButton,
                modifying && styles.modifyButtonBusy,
                pressed && !modifying && styles.pressed,
              ]}
            >
              {modifying ? (
                <>
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                  <Text style={styles.modifyText}>AI 修改中…</Text>
                </>
              ) : (
                <>
                  <Ionicons name="sparkles-outline" size={16} color={colors.onPrimary} />
                  <Text style={styles.modifyText}>修改计划</Text>
                </>
              )}
            </Pressable>

            {confirmDelete ? (
              <View style={styles.confirmRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.cancelButton,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setConfirmDelete(false)}
                  disabled={modifying}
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
                    close();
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
                disabled={modifying}
                accessibilityRole="button"
              >
                <Ionicons name="trash-outline" size={15} color={colors.danger} />
                <Text style={styles.deleteText}>删除计划</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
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
  requirementInput: {
    marginTop: 14,
    minHeight: 88,
    maxHeight: 140,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
    outlineStyle: 'solid',
    outlineWidth: 0,
    outlineColor: 'transparent',
  },
  errorText: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 17,
    color: colors.danger,
    textAlign: 'center',
  },
  modifyButton: {
    marginTop: 12,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modifyButtonBusy: {
    opacity: 0.75,
  },
  modifyText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  deleteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 40,
    marginTop: 10,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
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
  pressed: {
    opacity: 0.6,
  },
});
