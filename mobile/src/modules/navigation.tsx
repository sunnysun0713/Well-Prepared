import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/** 跨模块跳转目标:切换到指定模块并选中指定日期 */
export interface ModuleNavTarget {
  moduleId: string;
  /** 日期键 'YYYY-M-D',与任务数据层一致 */
  dateKey: string;
}

interface ModuleNavValue {
  /** 每次发起跳转自增;目标模块监听它来消费目标 */
  navVersion: number;
  /** 发起跳转:切到目标模块并选中日期 */
  navigateToDate: (moduleId: string, dateKey: string) => void;
  /** 目标模块消费待跳转目标;目标不属于本模块时返回 null 且不清除 */
  consumeNavTarget: (moduleId: string) => ModuleNavTarget | null;
  /** 查看待跳转目标(主界面据此切换模块),不清除 */
  peekNavTarget: () => ModuleNavTarget | null;
  /** 清除待跳转目标(用户手动切换模块时调用,避免残留误跳) */
  clearNavTarget: () => void;
}

const ModuleNavContext = createContext<ModuleNavValue | null>(null);

/**
 * 模块间跳转:任务载入导入完成后的提示可一键跳到「每日任务」并定位到日期。
 * 目标放在根部上下文里,切换模块不会丢失;由目标模块挂载后消费。
 */
export function ModuleNavProvider({ children }: { children: ReactNode }) {
  const targetRef = useRef<ModuleNavTarget | null>(null);
  const [navVersion, setNavVersion] = useState(0);

  const navigateToDate = useCallback((moduleId: string, dateKey: string) => {
    targetRef.current = { moduleId, dateKey };
    setNavVersion((v) => v + 1);
  }, []);

  const consumeNavTarget = useCallback((moduleId: string) => {
    const target = targetRef.current;
    if (!target || target.moduleId !== moduleId) return null;
    targetRef.current = null;
    return target;
  }, []);

  const peekNavTarget = useCallback(() => targetRef.current, []);

  const clearNavTarget = useCallback(() => {
    targetRef.current = null;
  }, []);

  const value = useMemo(
    () => ({ navVersion, navigateToDate, consumeNavTarget, peekNavTarget, clearNavTarget }),
    [navVersion, navigateToDate, consumeNavTarget, peekNavTarget, clearNavTarget],
  );
  return <ModuleNavContext.Provider value={value}>{children}</ModuleNavContext.Provider>;
}

export function useModuleNav(): ModuleNavValue {
  const ctx = useContext(ModuleNavContext);
  if (!ctx) {
    throw new Error('useModuleNav 必须在 ModuleNavProvider 内使用');
  }
  return ctx;
}
