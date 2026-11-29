import { useState, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ModuleBar } from '@/components/ModuleBar';
import { useModuleNav } from '@/modules/navigation';
import { useModuleOrder } from '@/modules/order';
import { colors } from '@/theme';

/** 主界面:顶部模块选择栏 + 当前激活模块的内容区 */
export default function HomeScreen() {
  const router = useRouter();
  const { modules } = useModuleOrder();
  const [activeId, setActiveId] = useState(() => modules[0]?.id ?? '');
  const { navVersion, peekNavTarget, clearNavTarget } = useModuleNav();
  const active = modules.find((module) => module.id === activeId) ?? modules[0];
  const ActiveComponent = active?.component;

  // 其它模块发起的跳转(如导入完成提示):渲染期切换到目标模块,日期由目标模块应用
  const [appliedNavVersion, setAppliedNavVersion] = useState(-1);
  const navTarget = peekNavTarget();
  if (navTarget && navVersion !== appliedNavVersion && navTarget.moduleId !== activeId) {
    setAppliedNavVersion(navVersion);
    setActiveId(navTarget.moduleId);
  }
  // 目标被消费后清除,避免残留导致后续误跳(仅改 ref,不触发重渲染)
  useEffect(() => {
    clearNavTarget();
  }, [navVersion, clearNavTarget]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ModuleBar
        modules={modules}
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
