/**
 * 任务来源留痕:记录任务来自哪张图片。
 * 图片压缩成小尺寸 JPEG data URI 后单独存 AsyncStorage,
 * 不写进任务存档,也不参与云同步(来源只在本机保留)。
 * 同一张图可能对应多条任务,按 data URI 去重后只存一份。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const STORAGE_KEY = 'task-sources-v1';
/** 来源缩略图宽度:备注窗口里预览足够,又不至于把本地存储撑爆 */
const SOURCE_IMAGE_WIDTH = 480;
/** JPEG 压缩质量 */
const SOURCE_IMAGE_QUALITY = 0.45;

/** 来源类型:AI 图片导入 / 手动添加图片 */
export type TaskSourceOrigin = 'import' | 'manual';

export interface TaskSource {
  /** 压缩后的图片 data URI 列表 */
  images: string[];
  origin: TaskSourceOrigin;
  updatedAt: number;
}

/** 存档格式:图片本体与任务引用分开,多条任务共用同一张图只存一份 */
interface StoredTaskSource {
  imageIds: string[];
  origin: TaskSourceOrigin;
  updatedAt: number;
}

interface SourceStore {
  version: 2;
  images: Record<string, string>;
  tasks: Record<string, StoredTaskSource>;
}

let store: SourceStore | null = null;
let loadPromise: Promise<SourceStore> | null = null;

function emptyStore(): SourceStore {
  return { version: 2, images: {}, tasks: {} };
}

/** 内容哈希:同一张图在一条任务里出现多次、或被多条任务引用时复用同一个 id */
const hashCache = new Map<string, string>();

function imageIdOf(dataUri: string): string {
  const cached = hashCache.get(dataUri);
  if (cached) return cached;
  // FNV-1a 32 位 + 长度,足够区分不同图片
  let hash = 2166136261;
  for (let i = 0; i < dataUri.length; i += 1) {
    hash ^= dataUri.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const id = `${(hash >>> 0).toString(36)}-${dataUri.length.toString(36)}`;
  hashCache.set(dataUri, id);
  return id;
}

/** 旧版按任务直接存数组的格式 → 新版去重格式 */
function migrateLegacy(value: unknown): SourceStore {
  const next = emptyStore();
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return next;
  for (const [taskId, raw] of Object.entries(value)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const images = Array.isArray(record.images)
      ? record.images.filter((uri): uri is string => typeof uri === 'string' && uri.length > 0)
      : [];
    if (images.length === 0) continue;
    const imageIds: string[] = [];
    for (const uri of images) {
      const id = imageIdOf(uri);
      next.images[id] = uri;
      if (!imageIds.includes(id)) imageIds.push(id);
    }
    next.tasks[taskId] = {
      imageIds,
      origin: record.origin === 'import' ? 'import' : 'manual',
      updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : Date.now(),
    };
  }
  return next;
}

/** 读取来源存档(只读一次,之后走内存缓存) */
async function loadStore(): Promise<SourceStore> {
  if (store) return store;
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed) &&
          (parsed as { version?: unknown }).version === 2
        ) {
          const candidate = parsed as SourceStore;
          store = {
            version: 2,
            images:
              typeof candidate.images === 'object' && candidate.images !== null
                ? candidate.images
                : {},
            tasks:
              typeof candidate.tasks === 'object' && candidate.tasks !== null
                ? candidate.tasks
                : {},
          };
        } else {
          store = migrateLegacy(parsed);
        }
      } catch {
        store = emptyStore();
      }
      return store;
    })();
  }
  return loadPromise;
}

/** 写入来源存档;失败静默,不影响任务本身 */
async function persistStore(): Promise<void> {
  if (!store) return;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 存储空间不足或 IO 失败时放弃来源留痕,不阻塞任务操作
  }
}

/** 清理没有任何任务引用的图片 */
function collectUnusedImages(current: SourceStore): void {
  const used = new Set<string>();
  for (const task of Object.values(current.tasks)) {
    for (const id of task.imageIds) used.add(id);
  }
  for (const id of Object.keys(current.images)) {
    if (!used.has(id)) delete current.images[id];
  }
}

/** 读取一条任务的来源;没有来源时返回 null */
export async function getTaskSource(taskId: string): Promise<TaskSource | null> {
  const current = await loadStore();
  const saved = current.tasks[taskId];
  if (!saved) return null;
  const images = saved.imageIds
    .map((id) => current.images[id])
    .filter((uri): uri is string => typeof uri === 'string' && uri.length > 0);
  if (images.length === 0) return null;
  return { images, origin: saved.origin, updatedAt: saved.updatedAt };
}

/** 覆盖一条任务的来源;images 为空时删除来源记录 */
export async function setTaskSource(
  taskId: string,
  images: string[],
  origin: TaskSourceOrigin,
): Promise<void> {
  const current = await loadStore();
  const clean = images.filter((uri) => typeof uri === 'string' && uri.length > 0);
  if (clean.length === 0) {
    if (current.tasks[taskId]) {
      delete current.tasks[taskId];
      collectUnusedImages(current);
      await persistStore();
    }
    return;
  }
  const imageIds: string[] = [];
  for (const uri of clean) {
    const id = imageIdOf(uri);
    current.images[id] = uri;
    if (!imageIds.includes(id)) imageIds.push(id);
  }
  current.tasks[taskId] = { imageIds, origin, updatedAt: Date.now() };
  // 保存后顺手清掉不再被任何任务引用的旧图
  collectUnusedImages(current);
  await persistStore();
}

/**
 * 向一条任务追加来源图片(保持原有图片在前面,新图片依次排在下一页)。
 * 若该任务原本没有来源记录,则新建。
 */
export async function appendTaskSource(
  taskId: string,
  images: string[],
  origin: TaskSourceOrigin,
): Promise<void> {
  const clean = images.filter((uri) => typeof uri === 'string' && uri.length > 0);
  if (clean.length === 0) return;
  const current = await loadStore();
  const existing = current.tasks[taskId];
  const imageIds: string[] = existing ? [...existing.imageIds] : [];
  for (const uri of clean) {
    const id = imageIdOf(uri);
    current.images[id] = uri;
    if (!imageIds.includes(id)) imageIds.push(id);
  }
  current.tasks[taskId] = {
    imageIds,
    // 原任务或本次有任一来自图片导入,都标记为 import
    origin: existing?.origin === 'import' || origin === 'import' ? 'import' : 'manual',
    updatedAt: Date.now(),
  };
  await persistStore();
}

/**
 * 新任务覆盖旧的重复任务时,把旧任务的来源图片迁移到新任务:
 * 旧任务的照片保留在前,新任务已有的照片依次排在后面的页,并清理旧任务记录。
 */
export async function transferTaskSources(
  oldTaskIds: string[],
  newTaskId: string,
): Promise<void> {
  if (oldTaskIds.length === 0) return;
  const current = await loadStore();
  const mergedIds: string[] = [];
  let hasImportOrigin = false;
  let removedOld = false;

  for (const oldId of oldTaskIds) {
    if (oldId === newTaskId) continue;
    const saved = current.tasks[oldId];
    if (!saved) continue;
    if (saved.origin === 'import') hasImportOrigin = true;
    for (const imgId of saved.imageIds) {
      if (current.images[imgId] && !mergedIds.includes(imgId)) {
        mergedIds.push(imgId);
      }
    }
    delete current.tasks[oldId];
    removedOld = true;
  }

  if (mergedIds.length === 0 && !removedOld) return;

  const existingNew = current.tasks[newTaskId];
  if (existingNew) {
    if (existingNew.origin === 'import') hasImportOrigin = true;
    for (const imgId of existingNew.imageIds) {
      if (current.images[imgId] && !mergedIds.includes(imgId)) {
        mergedIds.push(imgId);
      }
    }
  }

  if (mergedIds.length > 0) {
    current.tasks[newTaskId] = {
      imageIds: mergedIds,
      origin: hasImportOrigin ? 'import' : 'manual',
      updatedAt: Date.now(),
    };
  }
  collectUnusedImages(current);
  await persistStore();
}

/** 批量删除任务时同步清理来源记录与不再被引用的图片 */
export async function deleteTaskSources(taskIds: string[]): Promise<void> {
  if (taskIds.length === 0) return;
  const current = await loadStore();
  let changed = false;
  for (const id of taskIds) {
    if (current.tasks[id]) {
      delete current.tasks[id];
      changed = true;
    }
  }
  if (!changed) return;
  collectUnusedImages(current);
  await persistStore();
}

/** 同一张图可能对应多条任务,压缩结果按 uri 缓存,避免重复处理 */
const dataUriCache = new Map<string, Promise<string | null>>();

async function compressSourceImage(uri: string): Promise<string | null> {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    ctx.resize({ width: SOURCE_IMAGE_WIDTH });
    const rendered = await ctx.renderAsync();
    const result = await rendered.saveAsync({
      base64: true,
      compress: SOURCE_IMAGE_QUALITY,
      format: SaveFormat.JPEG,
    });
    return result.base64 ? `data:image/jpeg;base64,${result.base64}` : null;
  } catch {
    return null;
  }
}

/** 把图片压缩成来源缩略图;失败返回 null */
export function sourceImageDataUri(uri: string): Promise<string | null> {
  const cached = dataUriCache.get(uri);
  if (cached) return cached;
  const promise = compressSourceImage(uri);
  dataUriCache.set(uri, promise);
  return promise;
}

/** 图片导入的任务:把原始图片(支持单张或多张)压缩后按顺序追加到任务上 */
export async function attachImportedSource(
  taskId: string,
  imageUri: string | string[] | undefined,
): Promise<void> {
  if (!imageUri) return;
  const uris = Array.isArray(imageUri) ? imageUri : [imageUri];
  const images: string[] = [];
  for (const uri of uris) {
    if (!uri) continue;
    const dataUri = await sourceImageDataUri(uri);
    if (dataUri) images.push(dataUri);
  }
  if (images.length > 0) await appendTaskSource(taskId, images, 'import');
}
