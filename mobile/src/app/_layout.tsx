import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AiSettingsProvider } from '@/ai/settings';
import { ReminderOptionsProvider } from '@/data/reminder-options';
import { TasksProvider } from '@/data/tasks-context';
import { ModuleNavProvider } from '@/modules/navigation';
import { ImportSessionProvider } from '@/modules/task-import/session';
import { ensureNotificationChannel } from '@/notifications';

export default function RootLayout() {
  // 创建安卓通知渠道(Android 13+ 权限弹窗的前提)
  useEffect(() => {
    void ensureNotificationChannel();
  }, []);

  return (
    <ReminderOptionsProvider>
      <ModuleNavProvider>
        <TasksProvider>
          <AiSettingsProvider>
            <ImportSessionProvider>
              <StatusBar style="dark" />
              <Stack>
                <Stack.Screen name="index" options={{ headerShown: false }} />
                <Stack.Screen name="module-manager" options={{ title: '管理模块' }} />
              </Stack>
            </ImportSessionProvider>
          </AiSettingsProvider>
        </TasksProvider>
      </ModuleNavProvider>
    </ReminderOptionsProvider>
  );
}
