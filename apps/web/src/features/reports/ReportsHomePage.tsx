'use client';

import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import ReportsPage from './ReportsPage';

export default function ReportsHomePage() {
  const workspace = useCurrentWorkspace();
  const t = useTranslations('reports');

  if (!workspace) return <p className="p-6">{t('loading')}</p>;
  if (workspace.locked || (workspace.role !== 'owner' && workspace.role !== 'admin')) {
    return (
      <p className="p-6" role="alert">
        {t('denied')}
      </p>
    );
  }
  return <ReportsPage />;
}
