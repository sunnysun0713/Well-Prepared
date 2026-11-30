import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ExtractionPreset } from '@/ai/presets';
import { useAiSettings } from '@/ai/settings';
import { ReminderTimeModal } from '@/components/ReminderTimeModal';
import { reminderLabel } from '@/data/reminder-options';
import { DEFAULT_REMINDER_SOUND } from '@/data/reminder-sounds';
import { ensureNotificationPermission, NOTIFICATIONS_SUPPORTED } from '@/notifications';

const ACCENT = '#4F46E5';

interface Props {
  visible: boolean;
  /** 要配置规划提醒的模板 */
  preset: ExtractionPreset | null;
  onClose: () => void;
}

/** 模板的「规划」设置:设置用该模板导入任务时自动带上的闹钟与短信提醒 */
export function ImportReminderModal({ visible, preset, onClose }: Props) {
  const { settings, updateSettings } = useAiSettings();
  const [prevKey, setPrevKey] = useState('');
  const [remind, setRemind] = useState<number | null>(preset?.remindMinutes ?? null);
  const [sound, setSound] = useState(
    preset?.remindSound || DEFAULT_REMINDER_SOUND,
  );
  const [smsRemind, setSmsRemind] = useState<number | null>(
    preset?.smsRemindMinutes ?? null,
  );
  const [smsSound, setSmsSound] = useState(
    preset?.smsRemindSound || DEFAULT_REMINDER_SOUND,
  );
  const [reminderOpen, setReminderOpen] = useState(false);
  const [smsReminderOpen, setSmsReminderOpen] = useState(false);
  const [error, setError] = useState('');

  // 打开弹窗或切换模板时重置为该模板已保存设置(渲染期间派生,避免 effect 内 setState)
  const openKey = visible && preset ? preset.id : '';
  if (openKey !== prevKey) {
    setPrevKey(openKey);
    if (visible && preset) {
      setRemind(preset.remindMinutes ?? null);
      setSound(preset.remindSound || DEFAULT_REMINDER_SOUND);
      setSmsRemind(preset.smsRemindMinutes ?? null);
      setSmsSound(preset.smsRemindSound || DEFAULT_REMINDER_SOUND);
      setReminderOpen(false);
      setSmsReminderOpen(false);
      setError('');
    }
  }

  const save = async () => {
    if (!preset) return;
    // 开启自动提醒前确认通知权限,避免"设了却不响"
    if ((remind != null || smsRemind != null) && NOTIFICATIONS_SUPPORTED) {
      const granted = await ensureNotificationPermission();
      if (!granted) {
        setError('通知权限被拒绝,提醒不会生效;请开启权限或关闭提醒后再保存');
        return;
      }
    }
    updateSettings({
      ...settings,
      templates: settings.templates.map((t) =>
        t.id === preset.id
          ? {
              ...t,
              remindMinutes: remind,
              remindSound: sound,
              smsRemindMinutes: smsRemind,
              smsRemindSound: smsSound,
            }
          : t,
      ),
    });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>{preset ? `${preset.name} · 规划` : '规划'}</Text>
          <Text style={styles.hint}>使用该模板导入的任务会自动带上这里的提醒</Text>

          <Text style={styles.label}>闹钟提醒</Text>
          <View style={styles.reminderRow}>
            <Pressable
              onPress={() => setRemind(remind != null ? null : 10)}
              accessibilityRole="switch"
              accessibilityState={{ checked: remind != null }}
              accessibilityLabel="闹钟提醒开关"
              style={({ pressed }) => [
                styles.reminderIconToggle,
                remind != null && styles.reminderIconToggleActive,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name={remind != null ? 'alarm' : 'alarm-outline'}
                size={18}
                color={remind != null ? ACCENT : '#9CA3AF'}
              />
            </Pressable>
            <Pressable
              style={[styles.reminderButton, remind == null && styles.reminderButtonDisabled]}
              disabled={remind == null}
              onPress={() => setReminderOpen(true)}
            >
              <Text style={styles.reminderButtonText}>
                {remind != null ? reminderLabel(remind) : '未开启'}
              </Text>
              <Text style={styles.reminderButtonHint}>设置时间</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>短信提醒</Text>
          <View style={styles.reminderRow}>
            <Pressable
              onPress={() => setSmsRemind(smsRemind != null ? null : 10)}
              accessibilityRole="switch"
              accessibilityState={{ checked: smsRemind != null }}
              accessibilityLabel="短信提醒开关"
              style={({ pressed }) => [
                styles.reminderIconToggle,
                smsRemind != null && styles.reminderIconToggleActive,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name={smsRemind != null ? 'mail' : 'mail-outline'}
                size={17}
                color={smsRemind != null ? ACCENT : '#9CA3AF'}
              />
            </Pressable>
            <Pressable
              style={[
                styles.reminderButton,
                smsRemind == null && styles.reminderButtonDisabled,
              ]}
              disabled={smsRemind == null}
              onPress={() => setSmsReminderOpen(true)}
            >
              <Text style={styles.reminderButtonText}>
                {smsRemind != null ? reminderLabel(smsRemind) : '未开启'}
              </Text>
              <Text style={styles.reminderButtonHint}>设置时间</Text>
            </Pressable>
          </View>
          <Text style={styles.note}>短信提醒会单独弹出一条消息,时间可与闹钟不同</Text>
          {!NOTIFICATIONS_SUPPORTED && (
            <Text style={styles.note}>提醒仅在手机上生效,浏览器预览不支持</Text>
          )}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <Pressable style={[styles.button, styles.cancelButton]} onPress={onClose}>
              <Text style={styles.cancelText}>取消</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.confirmButton]} onPress={save}>
              <Text style={styles.confirmText}>保存</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>

      <ReminderTimeModal
        visible={reminderOpen}
        value={remind}
        onClose={() => setReminderOpen(false)}
        onSelect={setRemind}
        onDeleted={(minutes) => {
          if (remind === minutes) setRemind(10);
        }}
        sound={sound}
        onSelectSound={setSound}
      />

      <ReminderTimeModal
        visible={smsReminderOpen}
        value={smsRemind}
        onClose={() => setSmsReminderOpen(false)}
        onSelect={setSmsRemind}
        onDeleted={(minutes) => {
          if (smsRemind === minutes) setSmsRemind(10);
        }}
        sound={smsSound}
        onSelectSound={setSmsSound}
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
  },
  card: {
    width: 300,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1F2937',
    textAlign: 'center',
  },
  hint: {
    fontSize: 11,
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 8,
    lineHeight: 16,
  },
  label: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 8,
    marginBottom: 6,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reminderIconToggle: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reminderIconToggleActive: {
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
  },
  pressed: {
    opacity: 0.55,
  },
  reminderButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 36,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    backgroundColor: '#FFFFFF',
  },
  reminderButtonDisabled: {
    opacity: 0.5,
  },
  reminderButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: ACCENT,
  },
  reminderButtonHint: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  note: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 8,
  },
  error: {
    fontSize: 11,
    color: '#DC2626',
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  button: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: '#F3F4F6',
  },
  confirmButton: {
    backgroundColor: ACCENT,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
  },
});
