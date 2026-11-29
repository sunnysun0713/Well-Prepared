import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MODULES } from './registry';
import type { AppModule } from './types';

/** 模块顺序存档键:保存模块 id 数组 */
const STORAGE_KEY = 'module-order-v1';

/** 按存档顺序排列模块;新注册的模块自动追加到末尾 */
function applyOrder(savedIds: string[]): AppModule[] {
  const byId = new Map(MODULES.map((module) => [module.id, module]));
  const ordered: AppModule[] = [];
  for (const id of savedIds) {
    const module = byId.get(id);
    if (!module) continue;
    ordered.push(module);
    byId.delete(id);
  }
  for (const module of MODULES) {
    if (byId.has(module.id)) ordered.push(module);
  }
  return ordered;
}

interface ModuleOrderValue {
  /** 按用户自定义顺序排列的模块 */
  modules: AppModule[];
  /** 把第 from 个模块移动到第 to 个位置 */
  moveModule: (from: number, to: number) => void;
}

const ModuleOrderContext = createContext<ModuleOrderValue | null>(null);

/** 模块顺序提供者:管理模块页拖动排序,顶部模块栏同步生效并持久化 */
export function ModuleOrderProvider({ children }: { children: ReactNode }) {
  const [savedIds, setSavedIds] = useState<string[]>(() => MODULES.map((m) => m.id));
  const [hydrated, setHydrated] = useState(false);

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
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            setSavedIds(parsed.filter((id): id is string => typeof id === 'string'));
          }
        } catch {
          // 存档损坏时使用注册表默认顺序
        }
      }
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(savedIds)).catch(() => {
      // 保存失败下次变更时重试
    });
  }, [hydrated, savedIds]);

  const modules = useMemo(() => applyOrder(savedIds), [savedIds]);

  const moveModule = useCallback(
    (from: number, to: number) => {
      const currentIds = applyOrder(savedIds).map((module) => module.id);
      if (from === to || from < 0 || from >= currentIds.length) return;
      const next = [...currentIds];
      const [moved] = next.splice(from, 1);
      next.splice(Math.max(0, Math.min(next.length, to)), 0, moved);
      setSavedIds(next);
    },
    [savedIds],
  );

  const value = useMemo(() => ({ modules, moveModule }), [modules, moveModule]);

  return (
    <ModuleOrderContext.Provider value={value}>{children}</ModuleOrderContext.Provider>
  );
}

export function useModuleOrder(): ModuleOrderValue {
  const ctx = useContext(ModuleOrderContext);
  if (!ctx) {
    throw new Error('useModuleOrder 必须在 ModuleOrderProvider 内使用');
  }
  return ctx;
}
