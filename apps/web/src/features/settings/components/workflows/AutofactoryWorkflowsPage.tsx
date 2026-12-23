'use client';

import { useState } from 'react';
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
import AutofactoryWorkflowCanvas from './AutofactoryWorkflowCanvas';

export default function AutofactoryWorkflowsPage() {
  const t = useTranslations('teams');
  const common = useTranslations('common');
  const sections = useTranslations('sections.settings');
  const workspace = useCurrentWorkspace();
  const teamsQuery = useTeamsQuery();
  const [selection, setSelection] = useState('');
  const [openTeamId, setOpenTeamId] = useState<number | null>(null);
  const teams = (teamsQuery.data ?? []).filter(
    (team) =>
      workspace && !workspace.locked && team.workspaceId === workspace.id && team.role === 'owner',
  );
  const selected = teams.find((team) => String(team.id) === selection) ?? teams[0];
  const openTeam = teams.find((team) => team.id === openTeamId);

  return (
    <SectionPageView title={sections('workflows.label')} description="Autofactory" wide>
      {teamsQuery.isPending ? (
        <p>{common('loading')}</p>
      ) : teamsQuery.isError ? (
        <p role="alert">{teamsQuery.error.message}</p>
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
      {selected && <AutofactoryWorkflowCanvas key={selected.id} teamId={selected.id} />}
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
