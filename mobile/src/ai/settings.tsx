import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_REMINDER_SOUND } from '@/data/reminder-sounds';
import { DEFAULT_PRESET_ID, LEGACY_OUTPUT_RULES_VERSIONS, OUTPUT_RULES, PRESETS, type ExtractionPreset } from './presets';
import { PROVIDERS } from './providers';

/** AI 设置:视觉服务 + API key + 导入模式 + 模板(含各模板独立提醒规划);数据结构变化时改版本号 */
export interface AiSettings {
  providerId: string;
  /** 各视觉服务分别保存的 API Key(服务商 id → key) */
  apiKeys: Record<string, string>;
  /** 用户自定义的模型名;空串表示使用服务商默认模型(仅 customModel 为 true 的服务商生效) */
  customModel: string;
  /** true = 提取后直接写入任务;false = 弹确认列表由用户勾选 */
  autoImport: boolean;
  /** 提取模板列表(内置模板与自定义模板都在这里,可增删,每个模板可独立配置规划提醒) */
  templates: ExtractionPreset[];
  /** 当前使用的模板 id;模板被删空时为空串 */
  presetId: string;
}

const STORAGE_KEY = 'ai-settings-v1';

/** 内置模板副本,避免运行时改动污染常量 */
function defaultTemplates(): ExtractionPreset[] {
  return PRESETS.map((preset) => ({ ...preset }));
}

const DEFAULT_SETTINGS: AiSettings = {
  // 比赛作品默认走华为云 MaaS,突出全链路华为云;用户可在设置中切换
  providerId: 'huawei-maas',
  apiKeys: {},
  customModel: '',
  autoImport: false,
  templates: defaultTemplates(),
  presetId: DEFAULT_PRESET_ID,
};

/** 旧版本的预设改名表,用于迁移到模板列表 */
function parsePresetNames(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {};
  const names: Record<string, string> = {};
  for (const [id, name] of Object.entries(value)) {
    if (typeof name === 'string' && name.trim()) names[id] = name;
  }
  return names;
}

function parseRemindMinutes(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** 校验存档中的模板数组;全部无效时返回 null,使用默认模板 */
function parseTemplates(value: unknown): ExtractionPreset[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0) return [];
  const templates: ExtractionPreset[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const raw = item as Record<string, unknown>;
    if (
      typeof raw.id !== 'string' ||
      typeof raw.name !== 'string' ||
      typeof raw.prompt !== 'string'
    ) {
      continue;
    }
    templates.push({
      id: raw.id,
      name: raw.name,
      icon: typeof raw.icon === 'string' && raw.icon ? raw.icon : '📄',
      prompt: raw.prompt,
      remindMinutes: parseRemindMinutes(raw.remindMinutes),
      remindSound: typeof raw.remindSound === 'string' ? raw.remindSound : DEFAULT_REMINDER_SOUND,
      smsRemindMinutes: parseRemindMinutes(raw.smsRemindMinutes),
      smsRemindSound:
        typeof raw.smsRemindSound === 'string' ? raw.smsRemindSound : DEFAULT_REMINDER_SOUND,
    });
  }
  return templates.length > 0 ? templates : null;
}

/** 校验存档中的分服务 API Key 表;无效时返回 null */
function parseApiKeys(value: unknown): Record<string, string> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const keys: Record<string, string> = {};
  for (const [id, key] of Object.entries(value)) {
    if (typeof key === 'string') keys[id] = key;
  }
  return keys;
}

/** 旧版模板提示词已内置旧输出规则:加载时替换为新版(支持跨多天 endDate 等规则) */
function migrateTemplatePrompt(prompt: string): string {
  if (prompt.includes(OUTPUT_RULES)) return prompt;
  for (const legacy of LEGACY_OUTPUT_RULES_VERSIONS) {
    if (prompt.includes(legacy)) {
      return prompt.replace(legacy, OUTPUT_RULES);
    }
  }
  return prompt;
}

type Action = { type: 'REPLACE'; settings: AiSettings };

function reducer(_state: AiSettings, action: Action): AiSettings {
  return action.settings;
}

interface AiSettingsContextValue {
  settings: AiSettings;
  updateSettings: (settings: AiSettings) => void;
}

const AiSettingsContext = createContext<AiSettingsContextValue | null>(null);

/** AI 设置提供者:AsyncStorage 持久化,重启后保留所选服务与 key */
export function AiSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, dispatch] = useReducer(reducer, DEFAULT_SETTINGS);
  // 本地存档读取完成后才允许回写,避免用默认设置覆盖存档
  const [hydrated, setHydrated] = useState(false);

  // 启动时读取本地存档
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let raw: string | null = null;
      try {
        raw = await AsyncStorage.getItem(STORAGE_KEY);
      } catch {
        raw = null;
      }
      if (cancelled) return;
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Partial<AiSettings> & {
            presetNames?: unknown;
            importReminderMinutes?: unknown;
            importReminderSound?: unknown;
            importSmsRemindMinutes?: unknown;
            importSmsRemindSound?: unknown;
          };
          const legacyNames = parsePresetNames(parsed.presetNames);
          // 旧版存档里全局的「规划」提醒:若模板本身尚未存提醒字段,迁移到各个模板上避免升级丢失设置
          const legacyRemind = parseRemindMinutes(parsed.importReminderMinutes);
          const legacyRemindSound =
            typeof parsed.importReminderSound === 'string'
              ? parsed.importReminderSound
              : DEFAULT_REMINDER_SOUND;
          const legacySmsRemind = parseRemindMinutes(parsed.importSmsRemindMinutes);
          const legacySmsRemindSound =
            typeof parsed.importSmsRemindSound === 'string'
              ? parsed.importSmsRemindSound
              : DEFAULT_REMINDER_SOUND;
          const hasLegacyPlan = legacyRemind != null || legacySmsRemind != null;

          const rawTemplates = Array.isArray(parsed.templates) ? parsed.templates : null;
          const templatesHavePlanField =
            rawTemplates?.some(
              (item) =>
                typeof item === 'object' &&
                item !== null &&
                ('remindMinutes' in item || 'smsRemindMinutes' in item),
            ) ?? false;

          const templates = (
            parseTemplates(parsed.templates) ??
            defaultTemplates().map(
              (preset) => ({ ...preset, name: legacyNames[preset.id] ?? preset.name }),
            )
          ).map((template) => ({
            ...template,
            prompt: migrateTemplatePrompt(template.prompt),
            ...(hasLegacyPlan && !templatesHavePlanField
              ? {
                  remindMinutes: legacyRemind,
                  remindSound: legacyRemindSound,
                  smsRemindMinutes: legacySmsRemind,
                  smsRemindSound: legacySmsRemindSound,
                }
              : null),
          }));
          const presetId =
            typeof parsed.presetId === 'string' &&
            templates.some((template) => template.id === parsed.presetId)
              ? parsed.presetId
              : templates[0]?.id ?? '';
          const providerId =
            typeof parsed.providerId === 'string' &&
            PROVIDERS.some((provider) => provider.id === parsed.providerId)
              ? parsed.providerId
              : DEFAULT_SETTINGS.providerId;
          // 旧存档只有单个 apiKey:迁移给当时选中的服务商
          const legacyApiKey =
            typeof (parsed as Record<string, unknown>).apiKey === 'string'
              ? ((parsed as Record<string, unknown>).apiKey as string)
              : '';
          const apiKeys =
            parseApiKeys(parsed.apiKeys) ??
            (legacyApiKey ? { [providerId]: legacyApiKey } : {});
          dispatch({
            type: 'REPLACE',
            settings: {
              providerId,
              apiKeys,
              customModel:
                typeof parsed.customModel === 'string' ? parsed.customModel : '',
              autoImport:
                typeof parsed.autoImport === 'boolean' ? parsed.autoImport : DEFAULT_SETTINGS.autoImport,
              templates,
              presetId,
            },
          });
        } catch {
          // 存档损坏时继续使用默认设置
        }
      }
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 设置变化时自动保存
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings)).catch(() => {
      // 保存失败不影响本次使用,下次变更时重试
    });
  }, [hydrated, settings]);

  const updateSettings = useCallback(
    (s: AiSettings) => dispatch({ type: 'REPLACE', settings: s }),
    [],
  );

  const value = useMemo(() => ({ settings, updateSettings }), [settings, updateSettings]);

  return <AiSettingsContext.Provider value={value}>{children}</AiSettingsContext.Provider>;
}

export function useAiSettings(): AiSettingsContextValue {
  const ctx = useContext(AiSettingsContext);
  if (!ctx) {
    throw new Error('useAiSettings 必须在 AiSettingsProvider 内使用');
  }
  return ctx;
}
