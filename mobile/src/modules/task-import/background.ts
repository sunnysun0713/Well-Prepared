import { Platform } from 'react-native';

/**
 * 识别期间的前台服务(仅 Android):
 * 切到后台/息屏后由 HeadlessJS 任务继续执行识别与自动导入,
 * 即使 Activity 被系统暂停,HeadlessJS 任务仍持有 WakeLock 并推进 JS 定时器与网络回调。
 */

interface ProgressBarOptions {
  max: number;
  value: number;
  indeterminate?: boolean;
}

interface BackgroundTaskOptions {
  taskName: string;
  taskTitle: string;
  taskDesc: string;
  taskIcon: { name: string; type: string };
  color?: string;
  progressBar?: ProgressBarOptions;
  foregroundServiceType?: string[];
}

interface NotificationOptions {
  taskTitle?: string;
  taskDesc?: string;
  progressBar?: ProgressBarOptions;
}

interface BackgroundActions {
  start: (
    task: () => Promise<void>,
    options: BackgroundTaskOptions,
  ) => Promise<void>;
  stop: () => Promise<void>;
  updateNotification: (options: NotificationOptions) => Promise<void>;
  isRunning: () => boolean;
}

let service: BackgroundActions | null = null;

async function getService(): Promise<BackgroundActions | null> {
  if (Platform.OS !== 'android') return null;
  if (!service) {
    try {
      // 动态引入:Web/iOS 上不加载原生模块
      const mod = (await import('react-native-background-actions')) as unknown as {
        default: BackgroundActions;
      };
      service = mod.default;
    } catch {
      return null;
    }
  }
  return service;
}

/**
 * 在前台服务中执行识别工作:
 * - Android:把 work 作为 HeadlessJS 任务交给 RNBackgroundActionsTask 执行(持有 WakeLock,息屏后继续推进);
 *   若前台服务启动失败(如权限受限),自动回退到当前上下文直接执行,保证功能不中断。
 * - Web / iOS:直接在当前上下文执行 work。
 */
export async function runWithImportBackgroundService(
  imageCount: number,
  work: () => Promise<void>,
): Promise<void> {
  const bg = await getService();
  if (!bg) {
    await work();
    return;
  }

  let started = false;
  let taskPromise: Promise<void> | null = null;
  try {
    await bg.start(
      async () => {
        started = true;
        const p = work();
        taskPromise = p;
        await p;
      },
      {
        taskName: 'AI 图片识别',
        taskTitle: '有备 · 后台识别中',
        taskDesc: `正在识别 0 / ${imageCount} 张图片（息屏后继续运行）`,
        taskIcon: { name: 'ic_launcher', type: 'mipmap' },
        color: '#4F46E5',
        progressBar: {
          max: Math.max(1, imageCount),
          value: 0,
          indeterminate: imageCount <= 1,
        },
        foregroundServiceType: ['dataSync'],
      },
    );
  } catch {
    // 前台服务启动失败:回退到当前上下文直接跑
    if (!started) {
      await work();
      return;
    }
  }

  try {
    if (taskPromise) {
      await taskPromise;
    } else if (!started) {
      await work();
    }
  } finally {
    await stopImportBackgroundService();
  }
}

/** 更新通知栏上的识别进度(息屏/锁屏时可在通知栏看到实时进度) */
export async function updateImportBackgroundProgress(
  done: number,
  total: number,
): Promise<void> {
  const bg = service;
  if (!bg || !bg.isRunning()) return;
  try {
    await bg.updateNotification({
      taskTitle: '有备 · 后台识别中',
      taskDesc: `已识别 ${Math.min(done, total)} / ${total} 张图片（息屏后继续运行）`,
      progressBar: {
        max: Math.max(1, total),
        value: Math.min(done, total),
        indeterminate: false,
      },
    });
  } catch {
    // 通知更新失败不影响识别主流程
  }
}

export async function stopImportBackgroundService(): Promise<void> {
  const bg = service;
  if (!bg || !bg.isRunning()) return;
  try {
    await bg.stop();
  } catch {
    // 服务已结束或被系统回收,忽略
  }
}
