import { useState, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ModuleBar } from '@/components/ModuleBar';
import { MODULES, getModule } from '@/modules/registry';
import { useModuleNav } from '@/modules/navigation';
import { colors } from '@/theme';

/** 主界面:顶部模块选择栏 + 当前激活模块的内容区 */
export default function HomeScreen() {
  const router = useRouter();
  const [activeId, setActiveId] = useState(MODULES[0]?.id ?? '');
  const { navVersion, peekNavTarget, clearNavTarget } = useModuleNav();
  const active = getModule(activeId) ?? MODULES[0];
  const ActiveComponent = active?.component;

  // 其它模块发起的跳转(如导入完成提示):切换到目标模块,日期由目标模块消费
  useEffect(() => {
    const target = peekNavTarget();
    if (target && target.moduleId !== activeId) setActiveId(target.moduleId);
  }, [navVersion, activeId, peekNavTarget]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ModuleBar
        activeId={active?.id ?? ''}
        onSelect={(id) => {
          clearNavTarget();
          setActiveId(id);
        }}
        onManage={() => router.push('/module-manager')}
      />
      {ActiveComponent ? <ActiveComponent /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});
