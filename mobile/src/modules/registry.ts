import { dailyTasksModule } from './daily-tasks/module';
import { calendarModule } from './calendar/module';
import { taskImportModule } from './task-import/module';
import { regularTasksModule } from './regular-tasks/module';
import type { AppModule } from './types';

/**
 * 模块注册表:所有模块在此登记,数组顺序是默认显示顺序。
 * 用户可在「管理模块」页拖动排序,实际顺序由 order.tsx 提供。
 * 新增模块:在 src/modules 下建目录(module.ts + 界面组件),然后在此 import 并加入数组。
 */
export const MODULES: AppModule[] = [
  dailyTasksModule,
  calendarModule,
  taskImportModule,
  regularTasksModule,
];

export function getModule(id: string): AppModule | undefined {
  return MODULES.find((m) => m.id === id);
}
