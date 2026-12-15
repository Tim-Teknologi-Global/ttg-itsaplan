'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

export default function ReportsRedirect() {
  const router = useRouter();
  const workspaceSlug = useWorkspaceSlug();

  useEffect(() => {
    if (workspaceSlug) router.replace(`/${workspaceSlug}/-/reports/timesheet`);
  }, [router, workspaceSlug]);

  return null;
}
