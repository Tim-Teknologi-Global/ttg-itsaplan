'use client';

import { useParams } from 'next/navigation';
import AutofactoryWorkflowsPage from '@/features/settings/components/workflows/AutofactoryWorkflowsPage';

export default function Page() {
  const { workflowId } = useParams<{ workflowId: string }>();
  return <AutofactoryWorkflowsPage workflowId={workflowId} />;
}
