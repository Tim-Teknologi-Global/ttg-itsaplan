'use client';

import { FileBarChart, Workflow } from 'lucide-react';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import ReportsPage from '@/features/reports/ReportsPage';
import { useTranslations } from 'next-intl';
import type { HomeMenu, HomeSections } from '@/utils/homeSections';
import AutofactoryWorkflowsPage from '@/features/settings/components/workflows/AutofactoryWorkflowsPage';
export default function useHomeSections(core: HomeMenu): HomeSections {
  const t = useTranslations('sections.settings');
  const workspace = useCurrentWorkspace();
  const at = core.sections.findIndex((section) => section.slug === 'schedules') + 1;
  const sections = [
    ...core.sections.slice(0, at),
    {
      slug: 'workflows',
      label: t('workflows.label'),
      icon: Workflow,
      group: 'ai-team',
      Component: AutofactoryWorkflowsPage,
    },
    ...core.sections.slice(at),
  ];
  if (workspace && !workspace.locked)
    sections.splice(sections.findIndex((section) => section.slug === 'inbox') + 1, 0, {
      slug: 'reports',
      label: t('reports.label'),
      icon: FileBarChart,
      Component: ReportsPage,
    });
  return { ...core, sections, pending: false };
}
