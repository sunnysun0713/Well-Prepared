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

/** 长时任务起止提醒已读记录:dateKey → 已看过的派生标记 id */
const STORAGE_KEY = 'span-notice-seen-v1';

type SeenMap = Record<string, string[]>;

interface SpanNoticeValue {
  /** 该日期还没看过的长时任务起止标记 id;存档未就绪时返回空数组 */
  unseenMarkers: (dateKey: string, markerIds: string[]) => string[];
  /** 点进长时任务一侧后,把这些标记记为已看 */
  markSeen: (dateKey: string, markerIds: string[]) => void;
}

const SpanNoticeContext = createContext<SpanNoticeValue | null>(null);

function parseSeen(raw: string | null): SeenMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const result: SeenMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) continue;
      const ids = value.filter(
        (id): id is string => typeof id === 'string' && id.length > 0,
      );
      if (ids.length > 0) result[key] = [...new Set(ids)];
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * 长时任务起止提醒的已读状态:
 * 每日任务与日历共用一个胶囊红点,点进长时任务一侧后按「日期 + 派生标记 id」记为已读,
 * 本地持久化;同一长时任务改了日期会在新日期重新提醒。
 */
export function SpanNoticeProvider({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState<SeenMap>({});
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
      setSeen(parseSeen(raw));
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(seen)).catch(() => {
      // 保存失败不影响本次使用,下次变更时重试
    });
  }, [hydrated, seen]);

  const unseenMarkers = useCallback(
    (dateKey: string, markerIds: string[]) => {
      if (!hydrated) return [];
      const seenIds = seen[dateKey] ?? [];
      return markerIds.filter((id) => !seenIds.includes(id));
    },
    [hydrated, seen],
  );

  const markSeen = useCallback((dateKey: string, markerIds: string[]) => {
    if (markerIds.length === 0) return;
    setSeen((prev) => {
      const current = prev[dateKey] ?? [];
      const next = [...new Set([...current, ...markerIds])];
      if (next.length === current.length) return prev;
      return { ...prev, [dateKey]: next };
    });
  }, []);

  const value = useMemo(
    () => ({ unseenMarkers, markSeen }),
    [unseenMarkers, markSeen],
  );

  return (
    <SpanNoticeContext.Provider value={value}>{children}</SpanNoticeContext.Provider>
  );
}

export function useSpanNotice(): SpanNoticeValue {
  const ctx = useContext(SpanNoticeContext);
  if (!ctx) {
    throw new Error('useSpanNotice 必须在 SpanNoticeProvider 内使用');
  }
  return ctx;
}
