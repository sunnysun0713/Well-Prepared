import { useEffect, useState } from 'react';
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
import { checkSyncHealth, setSyncBaseUrl, syncBaseUrl, type SyncHealth } from '@/data/sync';
import { colors, radius } from '@/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
}

type HealthState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'off' }
  | { kind: 'fail' }
  | { kind: 'ok'; health: SyncHealth };

/** 云同步设置:运行期配置服务地址并探测连通性;地址仅存本机,空串表示纯本地 */
export function SyncSettingsModal({ visible, onClose }: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [url, setUrl] = useState(syncBaseUrl());
  const [health, setHealth] = useState<HealthState>({ kind: 'idle' });

  // 打开弹窗时重置为当前生效地址
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setUrl(syncBaseUrl());
      setHealth({ kind: 'idle' });
    }
  }

  // 已配置地址时,打开即探测一次连通性
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      if (!syncBaseUrl()) {
        setHealth({ kind: 'off' });
        return;
      }
      setHealth({ kind: 'checking' });
      const result = await checkSyncHealth();
      if (cancelled) return;
      setHealth(result ? { kind: 'ok', health: result } : { kind: 'fail' });
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const recheck = async () => {
    setHealth({ kind: 'checking' });
    const result = await checkSyncHealth();
    setHealth(result ? { kind: 'ok', health: result } : { kind: 'fail' });
  };

  const save = async () => {
    await setSyncBaseUrl(url);
    setHealth({ kind: 'idle' });
    onClose();
  };

  const statusLine = (() => {
    switch (health.kind) {
      case 'checking':
        return { icon: 'sync-outline' as const, text: '正在检测连接…', color: colors.textSecondary };
      case 'off':
        return { icon: 'cloud-offline-outline' as const, text: '未配置:任务仅保存在本机', color: colors.textMuted };
      case 'fail':
        return { icon: 'alert-circle-outline' as const, text: '连接失败:服务不可达或地址有误', color: colors.danger };
      case 'ok':
        return health.health.ok
          ? { icon: 'checkmark-circle-outline' as const, text: '已连通:数据库与缓存均正常', color: colors.success }
          : {
              icon: 'alert-circle-outline' as const,
              text: `服务在线,但${health.health.db === 'down' ? '数据库' : '缓存'}异常`,
              color: colors.warningText,
            };
      default:
        return null;
    }
  })();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title}>云同步</Text>

            <Text style={styles.label}>同步服务地址</Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              style={styles.input}
              placeholder="https://your-sync.example.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Text style={styles.note}>
              留空表示关闭云同步,任务仅保存在本机。配置后启动时自动与云端按时间戳合并;
              正式环境请使用 HTTPS 地址。
            </Text>

            {statusLine ? (
              <View style={styles.statusRow}>
                <Ionicons name={statusLine.icon} size={15} color={statusLine.color} />
                <Text style={[styles.statusText, { color: statusLine.color }]}>
                  {statusLine.text}
                </Text>
                {health.kind === 'ok' || health.kind === 'fail' ? (
                  <Pressable
                    onPress={() => void recheck()}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="重新检测"
                  >
                    <Text style={styles.recheck}>重测</Text>
                  </Pressable>
                ) : null}
                {health.kind === 'checking' ? (
                  <ActivityIndicator size="small" color={colors.textSecondary} />
                ) : null}
              </View>
            ) : null}

            <View style={styles.actions}>
              <Pressable style={[styles.button, styles.cancelButton]} onPress={onClose}>
                <Text style={styles.cancelText}>取消</Text>
              </Pressable>
              <Pressable style={[styles.button, styles.confirmButton]} onPress={() => void save()}>
                <Text style={styles.confirmText}>保存</Text>
              </Pressable>
            </View>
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
  },
  card: {
    width: 320,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 6,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    fontSize: 13,
    color: colors.text,
  },
  note: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 8,
    lineHeight: 16,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  statusText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  recheck: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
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
    fontWeight: '500',
    color: colors.onPrimary,
  },
});
