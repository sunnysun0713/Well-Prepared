/**
 * 云同步层:设备匿名 ID + 全量任务状态上传/拉取。
 * 同步失败一律静默降级为纯本地,不阻塞任何本地操作。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SYNC_BASE_URL } from '@/config';

/** 同步信封:设备全量任务状态 + 毫秒时间戳,云端按时间戳取新 */
export interface SyncEnvelope {
  state: unknown;
  updatedAt: number;
}

const DEVICE_KEY = 'sync-device-id-v1';
/** 运行期配置的服务地址存档键:仅存本机,空表示回退编译期常量 */
const SYNC_URL_KEY = 'sync-base-url-v1';
let cachedDeviceId: string | null = null;
let runtimeBaseUrl: string | null = null;

/** 启动时读取运行期配置的服务地址(在根部布局调用一次) */
export async function loadSyncUrlOverride(): Promise<void> {
  try {
    runtimeBaseUrl = await AsyncStorage.getItem(SYNC_URL_KEY);
  } catch {
    runtimeBaseUrl = null;
  }
}

/** 当前生效的服务地址:运行期配置优先于编译期常量,去掉末尾斜杠 */
export function syncBaseUrl(): string {
  return (runtimeBaseUrl ?? SYNC_BASE_URL).trim().replace(/\/+$/, '');
}

/** 保存运行期服务地址;空串表示清除配置(回退编译期常量,通常即纯本地) */
export async function setSyncBaseUrl(url: string): Promise<void> {
  const next = url.trim();
  runtimeBaseUrl = next;
  try {
    if (next) await AsyncStorage.setItem(SYNC_URL_KEY, next);
    else await AsyncStorage.removeItem(SYNC_URL_KEY);
  } catch {
    // 保存失败不影响本次运行,下次启动回退编译期常量
  }
}

/** 设备标识:首次生成后持久化,同一台设备始终用同一 ID 同步(无需注册登录) */
export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  let id: string | null = null;
  try {
    id = await AsyncStorage.getItem(DEVICE_KEY);
  } catch {
    id = null;
  }
  if (!id) {
    id = `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    AsyncStorage.setItem(DEVICE_KEY, id).catch(() => {
      // 写入失败下次重新生成,不影响本次同步
    });
  }
  cachedDeviceId = id;
  return id;
}

/** 云同步是否可用(未配置服务地址时保持关闭) */
export function syncEnabled(): boolean {
  return syncBaseUrl().length > 0;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 上传全量状态;失败静默,下次变更或启动时重试 */
export async function pushState(state: unknown, updatedAt: number): Promise<void> {
  if (!syncEnabled()) return;
  try {
    const deviceId = await getDeviceId();
    const res = await fetchWithTimeout(
      `${syncBaseUrl()}/sync/${deviceId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state, updatedAt }),
      },
      5000,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch {
    // 同步失败不影响本地使用
  }
}

/** 拉取云端状态;未配置、云端无数据或请求失败时返回 null */
export async function pullState(): Promise<SyncEnvelope | null> {
  if (!syncEnabled()) return null;
  try {
    const deviceId = await getDeviceId();
    const res = await fetchWithTimeout(`${syncBaseUrl()}/sync/${deviceId}`, { method: 'GET' }, 5000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { state?: unknown; updatedAt?: unknown };
    if (typeof data.state !== 'object' || data.state === null || typeof data.updatedAt !== 'number') {
      return null;
    }
    return { state: data.state, updatedAt: data.updatedAt };
  } catch {
    return null;
  }
}

/** 服务端健康状态:/health 返回 RDS 与 Redis 连通情况 */
export interface SyncHealth {
  ok: boolean;
  db: 'up' | 'down';
  redis: 'up' | 'down';
}

/** 探测云同步服务连通性;未配置或请求失败时返回 null */
export async function checkSyncHealth(): Promise<SyncHealth | null> {
  if (!syncEnabled()) return null;
  try {
    const res = await fetchWithTimeout(`${syncBaseUrl()}/health`, { method: 'GET' }, 4000);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<SyncHealth>;
    return {
      ok: data.ok === true,
      db: data.db === 'up' ? 'up' : 'down',
      redis: data.redis === 'up' ? 'up' : 'down',
    };
  } catch {
    return null;
  }
}
