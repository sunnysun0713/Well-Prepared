import { Platform } from 'react-native';

/** 读取 Web 端 ?demo= 参数;非 Web 或没有参数时返回 null */
export function demoParam(): string | null {
  if (Platform.OS !== 'web') return null;
  try {
    const search =
      (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return new URLSearchParams(search).get('demo');
  } catch {
    return null;
  }
}

/**
 * 测试预览:Web 端带 ?demo=dec10 时,把规律任务的「今天」固定为 2026-12-10,
 * 便于查看 12 月打卡与断电保护卡的效果;其它演示模式使用真实日期。
 */
export function demoToday(): Date | null {
  if (demoParam() !== 'dec10') return null;
  return new Date(2026, 11, 10, 10, 0, 0);
}

/**
 * 测试预览:?demo=today 时在统计页展示「今天」的全部显示状态。
 * 正常使用不会出现这个模块。
 */
export function demoShowTodayStates(): boolean {
  return demoParam() === 'today';
}

/** 规律任务使用的当前时间:测试模式返回固定演示日期,正常使用真实时间 */
export function currentDate(): Date {
  return demoToday() ?? new Date();
}
