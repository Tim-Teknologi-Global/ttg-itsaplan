'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PlannerView from './PlannerView';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import TimesheetView from './TimesheetView';
import ManagerReports from './ManagerReports';
import { useTeamsQuery } from '@/services/teams.service';

export default function ReportsPage() {
  const workspace = useCurrentWorkspace();
  const searchParams = useSearchParams();
  const planner = searchParams.get('tab') === 'planner';
  const manager = searchParams.get('tab') === 'manager';
  const teams = useTeamsQuery();
  const managed = (teams.data ?? []).filter(
    (team) =>
      team.workspaceId === workspace?.id && (team.role === 'owner' || team.role === 'manager'),
  );
  const tabs = managed.length ? ['timesheet', 'planner', 'manager'] : ['timesheet', 'planner'];
  const activeTab = planner ? 'planner' : manager ? 'manager' : 'timesheet';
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
        {tabs.map((tab) => {
          const params = new URLSearchParams(searchParams);
          if (tab === 'timesheet') params.delete('tab');
          else params.set('tab', tab);
          return (
            <Link
              key={tab}
              scroll={false}
              aria-current={activeTab === tab ? 'page' : undefined}
              className="border-b-2 border-transparent px-3 py-2 aria-[current=page]:border-primary aria-[current=page]:font-medium"
              href={`?${params}`}
            >
              {t(
                tab === 'manager'
                  ? 'manager.tab'
                  : tab === 'planner'
                    ? 'planner.tab'
                    : 'timesheetTab',
              )}
            </Link>
          );
        })}
      </nav>
      {manager &&
        (teams.isPending ? (
          <p role="status">{t('manager.loading')}</p>
        ) : teams.isError ? (
          <p role="alert">{t('manager.teamError')}</p>
        ) : (
          <ManagerReports key={workspace.id} teams={managed} />
        ))}
      <div hidden={!planner}>
        <PlannerView
          key={workspace.id}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          canViewAll={canViewAll}
          active={planner}
        />
      </div>
      {!planner && !manager && <TimesheetView workspace={workspace} canViewAll={canViewAll} />}
    </main>
  );
}
