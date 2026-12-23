'use client';

import { useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import SectionPageView from '@/components/common/page/SectionPageView';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useTeamsQuery } from '@/services/teams.service';
import AutofactoryAgentsDialog from './AutofactoryAgentsDialog';
import AutofactoryWorkflowList from './AutofactoryWorkflowList';
import AutofactoryWorkflowEditor from './AutofactoryWorkflowEditor';

export default function AutofactoryWorkflowsPage({ workflowId }: { workflowId?: string } = {}) {
  const t = useTranslations('teams');
  const common = useTranslations('common');
  const workflows = useTranslations('sections.autofactory');
  const sections = useTranslations('sections.settings');
  const workspace = useCurrentWorkspace();
  const teamsQuery = useTeamsQuery();
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const params = useSearchParams();
  const href = `/${workspaceSlug}/-/workflows`;
  const [selection, setSelection] = useState(params.get('team') ?? '');
  const [openTeamId, setOpenTeamId] = useState<number | null>(null);
  const teams = (teamsQuery.data ?? []).filter(
    (team) =>
      workspace && !workspace.locked && team.workspaceId === workspace.id && team.role === 'owner',
  );
  const selected = teams.find((team) => String(team.id) === selection) ?? teams[0];
  const openTeam = teams.find((team) => team.id === openTeamId);

  if (workflowId && selected && String(selected.id) === selection) {
    return (
      <AutofactoryWorkflowEditor
        key={`${selected.id}:${workflowId}`}
        teamId={selected.id}
        id={workflowId}
        backHref={`${href}?team=${selected.id}`}
      />
    );
  }

  return (
    <SectionPageView title={sections('workflows.label')} description="Autofactory" wide>
      {teamsQuery.isPending ? (
        <p>{common('loading')}</p>
      ) : teamsQuery.isError ? (
        <p role="alert">{teamsQuery.error.message}</p>
      ) : workflowId ? (
        <div className="space-y-2">
          <p role="alert">{workflows('workflowUnavailable')}</p>
          <Link href={href} className="underline">
            {workflows('backToWorkflows')}
          </Link>
        </div>
      ) : selected ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <Label htmlFor="autofactory-team">{t('sections.groups.team')}</Label>
            <Select value={String(selected.id)} onValueChange={setSelection}>
              <SelectTrigger id="autofactory-team">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={String(team.id)}>
                    <span dir="auto">{team.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => setOpenTeamId(selected.id)}>{t('sections.agents.title')}</Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t('agents.noAccess')}</p>
      )}
      {selected && !workflowId && (
        <AutofactoryWorkflowList key={selected.id} teamId={selected.id} href={href} />
      )}
      {openTeam && (
        <AutofactoryAgentsDialog
          key={openTeam.id}
          teamId={openTeam.id}
          onClose={() => setOpenTeamId(null)}
        />
      )}
    </SectionPageView>
  );
}
