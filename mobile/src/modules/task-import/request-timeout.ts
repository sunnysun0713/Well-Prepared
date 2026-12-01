/**
 * 单张图片识别超时的计时器:
 * - 在前台与息屏/后台(Android HeadlessJS 前台服务)均保持正常计时;
 * - 计时器跟随主取消信号,清理时一并移除。
 */

/** 创建跟随主取消信号、并带超时的子信号 */
export function linkAbort(signal: AbortSignal, timeoutMs: number) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  let timer: ReturnType<typeof setTimeout> | null = null;

  if (signal.aborted) {
    controller.abort();
  } else {
    signal.addEventListener('abort', onParentAbort);
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }

  return {
    signal: controller.signal,
    timedOut: () => !signal.aborted && controller.signal.aborted,
    cleanup: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      signal.removeEventListener('abort', onParentAbort);
    },
  };
}
