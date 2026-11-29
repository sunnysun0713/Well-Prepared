import { RegularTasksScreen } from '.';
import type { AppModule } from '../types';

export const regularTasksModule: AppModule = {
  id: 'regular-tasks',
  title: '规律任务',
  icon: 'repeat-outline',
  component: RegularTasksScreen,
};
