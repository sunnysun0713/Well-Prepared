import { useLocalSearchParams } from 'expo-router';
import { PlanConfigScreen } from '@/modules/regular-tasks/plan-config-screen';

/** 规律计划录入页:新建(/plan-config)或修改已有计划(带 planId) */
export default function PlanConfigRoute() {
  const params = useLocalSearchParams<{ planId?: string }>();
  const planId = typeof params.planId === 'string' && params.planId ? params.planId : undefined;
  return <PlanConfigScreen planId={planId} />;
}
