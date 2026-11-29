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
import { Ionicons } from '@expo/vector-icons';
import { GENERAL_PROMPT, OUTPUT_RULES, type ExtractionPreset } from '@/ai/presets';
import { useAiSettings } from '@/ai/settings';
import { colors, radius, shadow } from '@/theme';

const NAME_MAX_LENGTH = 12;
const RULES_PLACEHOLDER = '例如:从图片中提取所有会议安排,备注写地点';

/** 编辑模板时只展示用户写的规则部分,隐藏自动追加的 JSON 输出约束 */
export function stripOutputRules(prompt: string): string {
  return prompt.replace(OUTPUT_RULES, '').trim();
}

export const GENERAL_RULES = stripOutputRules(GENERAL_PROMPT);

/** 用户规则 → 完整提示词:留空用通用规则,未写输出格式时自动追加 JSON 约束 */
function buildPrompt(rules: string): string {
  const trimmed = rules.trim();
  if (!trimmed) return GENERAL_PROMPT;
  return trimmed.includes('只输出 JSON') ? trimmed : `${trimmed}\n${OUTPUT_RULES}`;
}

interface Props {
  visible: boolean;
  /** 传入时为编辑该模板;null 表示新增模板 */
  preset: ExtractionPreset | null;
  onClose: () => void;
}

/** 独立模板编辑/新建界面:脱离模板列表独立弹窗展示,避免列表内嵌表单挤压布局 */
export function TemplateEditorModal({ visible, preset, onClose }: Props) {
  const { settings, updateSettings } = useAiSettings();
  const [prevKey, setPrevKey] = useState('');
  const [name, setName] = useState('');
  const [rules, setRules] = useState('');
  const [error, setError] = useState('');

  // 打开弹窗或切换目标模板时回填当前值(渲染期间派生,避免 effect 内 setState)
  const openKey = visible ? (preset ? `edit:${preset.id}` : 'add') : '';
  if (openKey !== prevKey) {
    setPrevKey(openKey);
    if (visible) {
      if (preset) {
        setName(preset.name);
        const stripped = stripOutputRules(preset.prompt);
        // 通用规则不回填,让用户看到的是「留空 = AI 自动规划」
        setRules(stripped === GENERAL_RULES ? '' : stripped);
      } else {
        setName('');
        setRules('');
      }
      setError('');
    }
  }

  const save = () => {
    const trimmedName = name.trim().slice(0, NAME_MAX_LENGTH);
    if (!trimmedName) {
      setError('请填写模板名称');
      return;
    }
    const prompt = buildPrompt(rules);
    if (preset) {
      updateSettings({
        ...settings,
        templates: settings.templates.map((t) =>
          t.id === preset.id ? { ...t, name: trimmedName, prompt } : t,
        ),
      });
    } else {
      const created: ExtractionPreset = {
        id: `custom-${Date.now()}`,
        name: trimmedName,
        icon: '📄',
        prompt,
      };
      updateSettings({
        ...settings,
        templates: [...settings.templates, created],
        presetId: created.id,
      });
    }
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          {/* 遮罩作为兄弟层,拖动多行规则框选文字时不会误触关闭 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title}>{preset ? '编辑模板' : '添加模板'}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="关闭"
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <Ionicons name="close" size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.fieldHeader}>
              <Text style={styles.fieldLabel}>名称</Text>
              <Text style={styles.counter}>
                {name.length}/{NAME_MAX_LENGTH}
              </Text>
            </View>
            <TextInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                if (error) setError('');
              }}
              style={[styles.input, error ? styles.inputError : null]}
              placeholder="给模板起个名字"
              placeholderTextColor={colors.textMuted}
              maxLength={NAME_MAX_LENGTH}
              autoFocus
              accessibilityLabel="模板名称"
            />

            <View style={styles.fieldHeader}>
              <Text style={styles.fieldLabel}>提取规则</Text>
              <Text style={styles.optional}>选填</Text>
            </View>
            <TextInput
              value={rules}
              onChangeText={setRules}
              style={[styles.input, styles.rulesInput]}
              placeholder={RULES_PLACEHOLDER}
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              accessibilityLabel="提取规则"
            />
            <View style={styles.tipRow}>
              <Ionicons name="sparkles" size={12} color={colors.primary} />
              <Text style={styles.tipText}>不填也行,AI 会自己规划;输出格式自动补充</Text>
            </View>

            {error ? (
              <View style={styles.tipRow}>
                <Ionicons name="alert-circle-outline" size={13} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.actions}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
              >
                <Text style={styles.ghostText}>取消</Text>
              </Pressable>
              <Pressable
                onPress={save}
                accessibilityRole="button"
                style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryPressed]}
              >
                <Text style={styles.primaryText}>{preset ? '保存' : '保存模板'}</Text>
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
    paddingTop: 16,
    paddingHorizontal: 18,
    paddingBottom: 16,
    gap: 8,
    ...shadow.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  counter: {
    fontSize: 11,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  optional: {
    fontSize: 11,
    color: colors.textMuted,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  inputError: {
    borderColor: colors.danger,
  },
  rulesInput: {
    height: 150,
    paddingTop: 10,
    paddingBottom: 10,
    lineHeight: 20,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tipText: {
    flex: 1,
    fontSize: 11,
    color: colors.textSecondary,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  ghostButton: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  primaryButton: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: {
    backgroundColor: colors.primaryPressed,
  },
  primaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.55,
  },
});
