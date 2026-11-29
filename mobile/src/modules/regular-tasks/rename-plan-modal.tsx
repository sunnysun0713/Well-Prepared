import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius, shadow } from '@/theme';
import type { RegularPlan } from './types';

const TITLE_MAX_LENGTH = 16;

interface Props {
  visible: boolean;
  plan: RegularPlan | null;
  onClose: () => void;
  onSave: (title: string) => void;
}

/** 计划重命名:再次点击当前选中的计划标签时打开 */
export function RenamePlanModal({ visible, plan, onClose, onSave }: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  // 打开弹窗时带入当前计划名(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraft(plan?.title ?? '');
      setError('');
    }
  }

  if (!plan) return null;

  const save = () => {
    const title = draft.trim();
    if (!title) {
      setError('请填写计划名称');
      return;
    }
    onSave(title.slice(0, TITLE_MAX_LENGTH));
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          {/* 遮罩作为卡片的兄弟层,拖动输入框选字时不会误触关闭 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={styles.card}>
            <Text style={styles.title}>重命名计划</Text>
            <TextInput
              value={draft}
              onChangeText={(v) => {
                setDraft(v);
                if (error) setError('');
              }}
              style={[styles.input, error ? styles.inputError : null]}
              placeholder="给这个计划起个名字"
              placeholderTextColor={colors.textMuted}
              maxLength={TITLE_MAX_LENGTH}
              autoFocus
              accessibilityLabel="计划名称"
            />
            <Text style={styles.counter}>
              {draft.length} / {TITLE_MAX_LENGTH}
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.cancelButton,
                  pressed && styles.pressed,
                ]}
                onPress={onClose}
              >
                <Text style={styles.cancelText}>取消</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.confirmButton,
                  pressed && styles.pressed,
                ]}
                onPress={save}
                accessibilityRole="button"
                accessibilityLabel="保存计划名称"
              >
                <Text style={styles.confirmText}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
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
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingVertical: 18,
    paddingHorizontal: 18,
    ...shadow.card,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginBottom: 12,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  inputError: {
    borderColor: colors.danger,
  },
  counter: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'right',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  error: {
    fontSize: 12,
    color: colors.danger,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  button: {
    flex: 1,
    height: 40,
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
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.6,
  },
});
