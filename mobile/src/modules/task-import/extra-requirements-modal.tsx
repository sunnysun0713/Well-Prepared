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

/** 附加要求最大长度,与输入框限制保持一致 */
export const EXTRA_MAX_LENGTH = 200;

interface Props {
  visible: boolean;
  value: string;
  /** 识别中禁止修改 */
  editable?: boolean;
  onClose: () => void;
  onSave: (value: string) => void;
}

/** 附加要求编辑窗口:针对本批图片补充提示词,仅本次识别生效 */
export function ExtraRequirementsModal({
  visible,
  value,
  editable = true,
  onClose,
  onSave,
}: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draft, setDraft] = useState(value);

  // 打开窗口时带入当前附加要求(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) setDraft(value);
  }

  const save = () => {
    onSave(draft.trim());
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          {/* 遮罩是卡片的兄弟层,拖动输入框选择文字时不会误触关闭 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={styles.card}>
            <Text style={styles.title}>附加要求</Text>
            <Text style={styles.hint}>对本批图片的补充提示,仅本次识别生效</Text>

            <TextInput
              value={draft}
              onChangeText={setDraft}
              style={styles.input}
              placeholder="如:只提取会议类事项;忽略已取消的安排"
              placeholderTextColor={colors.textMuted}
              maxLength={EXTRA_MAX_LENGTH}
              multiline
              textAlignVertical="top"
              autoFocus
              editable={editable}
              accessibilityLabel="附加要求"
            />
            <Text style={styles.counter}>
              {draft.length} / {EXTRA_MAX_LENGTH}
            </Text>
            <Text style={styles.note}>识别完成后自动清空;取消识别则保留,方便重试</Text>

            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.cancelButton,
                  pressed && styles.pressed,
                ]}
                onPress={onClose}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>取消</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.confirmButton,
                  !editable && styles.buttonDisabled,
                  pressed && styles.pressed,
                ]}
                onPress={save}
                disabled={!editable}
                accessibilityRole="button"
                accessibilityState={{ disabled: !editable }}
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
    maxWidth: 360,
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
  },
  hint: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  input: {
    height: 140,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  counter: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'right',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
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
  buttonDisabled: {
    opacity: 0.4,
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
