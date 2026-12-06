import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AiSettingsProvider } from '@/ai/settings';
import { ReminderOptionsProvider } from '@/data/reminder-options';
import { loadSyncUrlOverride } from '@/data/sync';
import { SpanNoticeProvider } from '@/data/span-notice';
import { TasksProvider } from '@/data/tasks-context';
import { ModuleNavProvider } from '@/modules/navigation';
import { ModuleOrderProvider } from '@/modules/order';
import { RegularPlansProvider } from '@/modules/regular-tasks/store';
import { ImportSessionProvider } from '@/modules/task-import/session';
import { ensureNotificationChannel } from '@/notifications';

export default function RootLayout() {
  // 运行期云同步地址加载完成前不挂载数据层,保证启动合并用对地址
  const [ready, setReady] = useState(false);

  // 创建安卓通知渠道(Android 13+ 权限弹窗的前提);读取运行期云同步地址
  useEffect(() => {
    void ensureNotificationChannel();
    void loadSyncUrlOverride().then(() => setReady(true));
  }, []);

  if (!ready) return <StatusBar style="dark" />;

  return (
    <ReminderOptionsProvider>
      <ModuleOrderProvider>
        <ModuleNavProvider>
          <TasksProvider>
            <SpanNoticeProvider>
              <AiSettingsProvider>
                <RegularPlansProvider>
                  <ImportSessionProvider>
                    <StatusBar style="dark" />
                    <Stack>
                      <Stack.Screen name="index" options={{ headerShown: false }} />
                      <Stack.Screen name="module-manager" options={{ title: '管理模块' }} />
                      <Stack.Screen name="plan-config" options={{ headerShown: false }} />
                    </Stack>
                  </ImportSessionProvider>
                </RegularPlansProvider>
              </AiSettingsProvider>
            </SpanNoticeProvider>
          </TasksProvider>
        </ModuleNavProvider>
      </ModuleOrderProvider>
    </ReminderOptionsProvider>
  );
}
