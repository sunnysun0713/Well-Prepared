import { useState, type ComponentProps } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ExtractionPreset } from '@/ai/presets';
import { useAiSettings } from '@/ai/settings';
import { colors, radius, shadow } from '@/theme';
import { ImportReminderModal } from './import-reminder-modal';
import { GENERAL_RULES, stripOutputRules, TemplateEditorModal } from './template-editor-modal';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** 内置模板的显示图标;自定义模板统一用文档图标(数据里的 emoji 字段保持不变) */
const BUILTIN_ICONS: Record<string, IconName> = {
  general: 'document-text-outline',
  timetable: 'school-outline',
  meeting: 'megaphone-outline',
  handwritten: 'brush-outline',
};

function iconOf(preset: ExtractionPreset): IconName {
  return BUILTIN_ICONS[preset.id] ?? 'reader-outline';
}

/** 列表里的规则摘要:通用规则显示友好文案,其余显示规则首行 */
function rulesSummary(prompt: string): string {
  const rules = stripOutputRules(prompt);
  if (!rules || rules === GENERAL_RULES) return '通用规则,AI 自动规划';
  return rules.split('\n')[0];
}

function hasPlan(preset: ExtractionPreset): boolean {
  return preset.remindMinutes != null || preset.smsRemindMinutes != null;
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

/** 模板弹窗:选择模板,或针对每个模板单独设置「规划」提醒、打开新界面编辑、删除;底部添加新模板 */
export function PresetModal({ visible, onClose }: Props) {
  const { settings, updateSettings } = useAiSettings();
  const templates = settings.templates;
  const [prevVisible, setPrevVisible] = useState(visible);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // 编辑/新增界面目标:null 表示关闭,{ kind: 'add' } 新建,{ kind: 'edit', id } 编辑对应模板
  const [editorTarget, setEditorTarget] = useState<
    | { kind: 'add' }
    | { kind: 'edit'; id: string }
    | null
  >(null);
  // 正在设置「规划」提醒的模板 id
  const [planTargetId, setPlanTargetId] = useState<string | null>(null);

  // 打开模板列表时重置子界面与确认状态(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setPendingDeleteId(null);
      setEditorTarget(null);
      setPlanTargetId(null);
    }
  }

  const removeTemplate = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    updateSettings({
      ...settings,
      templates: next,
      presetId: settings.presetId === id ? (next[0]?.id ?? '') : settings.presetId,
    });
    setPendingDeleteId(null);
  };

  const selectTemplate = (id: string) => {
    updateSettings({ ...settings, presetId: id });
    onClose();
  };

  const editingPreset =
    editorTarget?.kind === 'edit'
      ? (templates.find((t) => t.id === editorTarget.id) ?? null)
      : null;
  const planPreset =
    planTargetId ? (templates.find((t) => t.id === planTargetId) ?? null) : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          {/* 标题栏 */}
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>提取模板</Text>
              <Text style={styles.subtitle}>点选模板切换,每个模板可单独设置提醒规划与规则</Text>
            </View>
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

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
          >
            {templates.map((preset) => {
              const selected = preset.id === settings.presetId;
              const confirmingDelete = pendingDeleteId === preset.id;
              const planActive = hasPlan(preset);
              return (
                <View
                  key={preset.id}
                  style={[styles.item, selected && styles.itemSelected]}
                >
                  <Pressable
                    onPress={() => selectTemplate(preset.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`模板 ${preset.name}`}
                    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                  >
                    <View style={[styles.iconWrap, selected && styles.iconWrapSelected]}>
                      <Ionicons
                        name={iconOf(preset)}
                        size={18}
                        color={selected ? colors.onPrimary : colors.primary}
                      />
                    </View>
                    <View style={styles.rowBody}>
                      <View style={styles.rowTitleLine}>
                        <Text
                          style={[styles.rowName, selected && styles.rowNameSelected]}
                          numberOfLines={1}
                        >
                          {preset.name}
                        </Text>
                        {selected && (
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color={colors.primary}
                          />
                        )}
                      </View>
                      <Text style={styles.rowDesc} numberOfLines={1}>
                        {rulesSummary(preset.prompt)}
                      </Text>
                    </View>

                    {confirmingDelete ? (
                      <View style={styles.deleteConfirm}>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setPendingDeleteId(null);
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          style={({ pressed }) => [styles.smallGhost, pressed && styles.pressed]}
                        >
                          <Text style={styles.smallGhostText}>取消</Text>
                        </Pressable>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            removeTemplate(preset.id);
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={`确认删除模板 ${preset.name}`}
                          style={({ pressed }) => [styles.smallDanger, pressed && styles.pressed]}
                        >
                          <Text style={styles.smallDangerText}>删除</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.rowActions}>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setPendingDeleteId(null);
                            setPlanTargetId(preset.id);
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={
                            planActive
                              ? `${preset.name} 规划:已开启导入提醒`
                              : `${preset.name} 规划:设置导入提醒`
                          }
                          style={({ pressed }) => [
                            styles.iconButton,
                            planActive && styles.planIconActive,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name={planActive ? 'mail' : 'mail-outline'}
                            size={17}
                            color={planActive ? colors.warningText : colors.textMuted}
                          />
                        </Pressable>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setPendingDeleteId(null);
                            setEditorTarget({ kind: 'edit', id: preset.id });
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={`编辑模板 ${preset.name}`}
                          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                        >
                          <Ionicons name="pencil-outline" size={16} color={colors.textMuted} />
                        </Pressable>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setPendingDeleteId(preset.id);
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={`删除模板 ${preset.name}`}
                          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                        >
                          <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                        </Pressable>
                      </View>
                    )}
                  </Pressable>
                </View>
              );
            })}

            {templates.length === 0 && (
              <View style={styles.empty}>
                <Ionicons name="albums-outline" size={28} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>还没有模板</Text>
                <Text style={styles.emptyHint}>点下方「添加模板」新建一个</Text>
              </View>
            )}

            <Pressable
              onPress={() => {
                setPendingDeleteId(null);
                setEditorTarget({ kind: 'add' });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={18} color={colors.primary} />
              <Text style={styles.addText}>添加模板</Text>
            </Pressable>
          </ScrollView>
        </Pressable>
      </Pressable>

      <TemplateEditorModal
        visible={editorTarget !== null && (editorTarget.kind === 'add' || editingPreset !== null)}
        preset={editingPreset}
        onClose={() => setEditorTarget(null)}
      />

      <ImportReminderModal
        visible={planPreset !== null}
        preset={planPreset}
        onClose={() => setPlanTargetId(null)}
      />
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
    maxWidth: 390,
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingTop: 18,
    paddingBottom: 12,
    ...shadow.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  item: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  itemSelected: {
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 8,
  },
  rowPressed: {
    opacity: 0.7,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSelected: {
    backgroundColor: colors.primary,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  rowNameSelected: {
    color: colors.primary,
  },
  rowDesc: {
    fontSize: 12,
    color: colors.textMuted,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  /** 规划入口:信封图标,已开启导入提醒时琥珀色高亮 */
  planIconActive: {
    backgroundColor: colors.warningSoft,
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteConfirm: {
    flexDirection: 'row',
    gap: 6,
  },
  smallGhost: {
    height: 28,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallGhostText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  smallDanger: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallDangerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  emptyHint: {
    fontSize: 12,
    color: colors.textMuted,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 44,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
  },
  addText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.55,
  },
});
