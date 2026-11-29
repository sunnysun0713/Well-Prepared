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
import { PROVIDERS } from '@/ai/providers';
import { useAiSettings } from '@/ai/settings';
import { checkSyncHealth, setSyncBaseUrl, syncBaseUrl, type SyncHealth } from '@/data/sync';
import { colors, radius, shadow } from '@/theme';

const ACCENT = '#4F46E5';

type SettingsTab = 'ai' | 'sync';

type HealthState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'off' }
  | { kind: 'fail' }
  | { kind: 'ok'; health: SyncHealth };

interface Props {
  visible: boolean;
  onClose: () => void;
}

/** 任务载入设置弹窗:顶部左右切换「AI 设置」与「云同步」两个界面 */
export function AiSettingsModal({ visible, onClose }: Props) {
  const { settings, updateSettings } = useAiSettings();
  const [prevVisible, setPrevVisible] = useState(visible);
  const [tab, setTab] = useState<SettingsTab>('ai');

  // AI 设置表单状态
  const [providerId, setProviderId] = useState(settings.providerId);
  const [keys, setKeys] = useState<Record<string, string>>(settings.apiKeys);
  const [customModel, setCustomModel] = useState(settings.customModel);
  // API Key 默认密文展示,投屏演示时不泄露;点眼睛图标临时切换明文
  const [keyVisible, setKeyVisible] = useState(false);

  // 云同步表单状态
  const [syncUrl, setSyncUrl] = useState(syncBaseUrl());
  const [health, setHealth] = useState<HealthState>({ kind: 'idle' });

  // 打开弹窗时重置为已保存设置(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setTab('ai');
      setProviderId(settings.providerId);
      setKeys(settings.apiKeys);
      setCustomModel(settings.customModel);
      setKeyVisible(false);
      setSyncUrl(syncBaseUrl());
      setHealth({ kind: 'idle' });
    }
  }

  // 切到「云同步」界面且尚未探测时,自动探测一次当前连通状态
  useEffect(() => {
    if (!visible || tab !== 'sync') return;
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
  }, [visible, tab]);

  const activeProvider = PROVIDERS.find((p) => p.id === providerId) ?? PROVIDERS[0];
  const apiKey = keys[providerId] ?? '';

  const recheckSync = async () => {
    setHealth({ kind: 'checking' });
    const result = await checkSyncHealth();
    setHealth(result ? { kind: 'ok', health: result } : { kind: 'fail' });
  };

  const save = async () => {
    // 空 key 不保存,避免切换服务后残留空字符串
    const apiKeys = Object.fromEntries(
      Object.entries(keys)
        .map(([id, key]) => [id, key.trim()] as const)
        .filter(([, key]) => key.length > 0),
    );
    updateSettings({
      ...settings,
      providerId,
      apiKeys,
      customModel: customModel.trim(),
    });
    await setSyncBaseUrl(syncUrl);
    setHealth({ kind: 'idle' });
    onClose();
  };

  const statusLine = (() => {
    switch (health.kind) {
      case 'checking':
        return {
          icon: 'sync-outline' as const,
          text: '正在检测连接…',
          color: colors.textSecondary,
        };
      case 'off':
        return {
          icon: 'cloud-offline-outline' as const,
          text: '未配置:任务仅保存在本机',
          color: colors.textMuted,
        };
      case 'fail':
        return {
          icon: 'alert-circle-outline' as const,
          text: '连接失败:服务不可达或地址有误',
          color: colors.danger,
        };
      case 'ok':
        return health.health.ok
          ? {
              icon: 'checkmark-circle-outline' as const,
              text: '已连通:数据库与缓存均正常',
              color: colors.success,
            }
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
      {/* behavior='height' 在安卓 Modal 内会挤压弹窗并渲染黑块,统一用 padding */}
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
            {/* 顶部左右切换:左边「AI 设置」,右边「云同步」 */}
            <View style={styles.tabBar} accessibilityRole="tablist">
              <Pressable
                style={[styles.tabItem, tab === 'ai' && styles.tabItemActive]}
                onPress={() => setTab('ai')}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'ai' }}
              >
                <Text style={[styles.tabText, tab === 'ai' && styles.tabTextActive]}>
                  AI 设置
                </Text>
              </Pressable>
              <Pressable
                style={[styles.tabItem, tab === 'sync' && styles.tabItemActive]}
                onPress={() => setTab('sync')}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'sync' }}
              >
                <Text style={[styles.tabText, tab === 'sync' && styles.tabTextActive]}>
                  云同步
                </Text>
              </Pressable>
            </View>

            {tab === 'ai' ? (
              <>
                <Text style={styles.label}>视觉服务</Text>
                <View style={styles.providerList}>
                  {PROVIDERS.map((p) => {
                    const active = providerId === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setProviderId(p.id)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {activeProvider.customModel ? (
                  <>
                    <Text style={styles.label}>模型名称</Text>
                    <TextInput
                      value={customModel}
                      onChangeText={setCustomModel}
                      style={styles.input}
                      placeholder="留空则使用默认视觉模型"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {activeProvider.modelHint ? (
                      <Text style={styles.note}>{activeProvider.modelHint}</Text>
                    ) : null}
                  </>
                ) : null}

                <Text style={styles.label}>API Key</Text>
                <View style={styles.keyRow}>
                  <TextInput
                    value={apiKey}
                    onChangeText={(v) => setKeys((prev) => ({ ...prev, [providerId]: v }))}
                    style={[styles.input, styles.keyInput]}
                    placeholder="粘贴服务商提供的 API Key"
                    placeholderTextColor="#9CA3AF"
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={!keyVisible}
                  />
                  <Pressable
                    style={({ pressed }) => [styles.eyeButton, pressed && styles.eyePressed]}
                    onPress={() => setKeyVisible((v) => !v)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={keyVisible ? '隐藏 API Key' : '显示 API Key'}
                  >
                    <Ionicons
                      name={keyVisible ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color="#6B7280"
                    />
                  </Pressable>
                </View>
                <Text style={styles.note}>
                  不同视觉服务的 API Key 分开保存,切换服务不会互相覆盖。
                  真实接口在浏览器自测时可能受跨域限制,手机端无此问题
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.label}>同步服务地址</Text>
                <TextInput
                  value={syncUrl}
                  onChangeText={setSyncUrl}
                  style={styles.input}
                  placeholder="https://your-sync.example.com"
                  placeholderTextColor="#9CA3AF"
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
                        onPress={() => void recheckSync()}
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
              </>
            )}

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
    width: 316,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 3,
    marginBottom: 8,
  },
  tabItem: {
    flex: 1,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabItemActive: {
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textMuted,
  },
  tabTextActive: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  label: {
    fontSize: 12,
    color: '#9CA3AF',
    marginBottom: 6,
    marginTop: 8,
  },
  providerList: {
    gap: 8,
  },
  chip: {
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: ACCENT,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#374151',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    color: '#1F2937',
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  keyInput: {
    flex: 1,
  },
  eyeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyePressed: {
    opacity: 0.6,
  },
  note: {
    fontSize: 11,
    color: '#9CA3AF',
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
