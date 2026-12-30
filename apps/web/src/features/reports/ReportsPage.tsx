'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PlannerView from './PlannerView';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import TimesheetView from './TimesheetView';

export default function ReportsPage() {
  const workspace = useCurrentWorkspace();
  const searchParams = useSearchParams();
  const planner = searchParams.get('tab') === 'planner';
  const t = useTranslations('reports');
  const sections = useTranslations('sections.settings');
  const title = sections('reports.label');
  const canView = !!workspace && !workspace.locked;
  const canViewAll = workspace?.role === 'owner' || workspace?.role === 'admin';
  useDocumentTitle(title);
  if (!workspace || !canView)
    return (
      <p className="p-6" role={workspace ? 'alert' : undefined}>
        {workspace ? t('denied') : t('loading')}
      </p>
    );
  return (
    <main className="space-y-5 overflow-auto p-6">
      <nav className="flex gap-2 border-b" aria-label={title}>
        {[false, true].map((showPlanner) => {
          const params = new URLSearchParams(searchParams);
          if (showPlanner) params.set('tab', 'planner');
          else params.delete('tab');
          return (
            <Link
              key={String(showPlanner)}
              scroll={false}
              aria-current={planner === showPlanner ? 'page' : undefined}
              className="border-b-2 border-transparent px-3 py-2 aria-[current=page]:border-primary aria-[current=page]:font-medium"
              href={`?${params}`}
            >
              {t(showPlanner ? 'planner.tab' : 'timesheetTab')}
            </Link>
          );
        })}
      </nav>
      <div hidden={!planner}>
        <PlannerView
          key={workspace.id}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          canViewAll={canViewAll}
          active={planner}
        />
      </div>
      {!planner && <TimesheetView workspace={workspace} canViewAll={canViewAll} />}
    </main>
  );
}
