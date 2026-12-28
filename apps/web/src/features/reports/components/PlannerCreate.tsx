'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import NewIssueModal from '@/features/issue/components/create/NewIssueModal';
import { useCycleOptionsQuery } from '@/services/cycles.service';
import { useProjectQuery, useProjectsQuery } from '@/services/projects.service';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import {
  plannerEventTypes,
  type PlannerEventInput,
  type PlannerProject,
} from '@/lib/api/endpoints/reports';
import type { NewIssueDefaults } from '@/utils/project';

export default function PlannerCreate({
  projects,
  defaults,
  onClose,
  onCreated,
  onNewEvent,
}: {
  projects: PlannerProject[];
  defaults: NewIssueDefaults;
  onClose: () => void;
  onCreated: () => void;
  onNewEvent: (type: PlannerEventInput['type']) => void;
}) {
  const t = useTranslations('reports.planner');
  const [selectedProject, setSelectedProject] = useState('');
  const [eventType, setEventType] = useState<PlannerEventInput['type'] | ''>('');
  const [picked, setPicked] = useState('');
  const project = useProjectQuery(picked || null);
  const available = useProjectsQuery(!!picked).data ?? [];
  const allowed = new Set(projects.map(({ id }) => id));
  const cycles = useCycleOptionsQuery(project.data?.project.cyclesEnabled ? picked : null);
  if (project.data?.permissions.work_items.create) {
    return (
      <NewIssueModal
        key={picked}
        project={{ ...project.data, plannedCycles: cycles.data ?? [] }}
        projectChoices={available
          .filter(({ id }) => allowed.has(id))
          .map((project) => ({ project }))}
        onProjectChange={(id) =>
          setPicked(projects.find((project) => project.id === id)?.ref ?? '')
        }
        defaults={defaults}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
  }
  return (
    <Modal title={t('events.newItem')} onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-2">
          <label className="grid gap-1 text-sm font-medium">
            {t('newTask')}
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={selectedProject}
              disabled={!projects.length}
              onChange={(e) => {
                setSelectedProject(e.target.value);
                setPicked('');
              }}
            >
              <option value="">{t('pickProject')}</option>
              {projects.map(({ id, ref, name }) => (
                <option key={id} value={ref}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {picked &&
            (project.isError || project.data ? (
              <p role="alert">{t('createUnavailable')}</p>
            ) : (
              <p>{t('loading')}</p>
            ))}
          {selectedProject && (
            <Button
              type="button"
              disabled={!!picked && project.isFetching}
              onClick={() => {
                if (picked === selectedProject) void project.refetch();
                else setPicked(selectedProject);
              }}
            >
              {t('newTask')}
            </Button>
          )}
        </div>
        <div className="space-y-2 border-t pt-4">
          <label className="grid gap-1 text-sm font-medium">
            {t('events.create')}
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={eventType}
              onChange={(e) => setEventType(e.target.value as typeof eventType)}
            >
              <option value="">{t('events.pickType')}</option>
              {plannerEventTypes.map((type) => (
                <option key={type} value={type}>
                  {t(`events.${type}`)}
                </option>
              ))}
            </select>
          </label>
          {eventType && (
            <Button type="button" onClick={() => onNewEvent(eventType)}>
              {t('events.create')}
            </Button>
          )}
        </div>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('cancel')}
        </Button>
      </div>
    </Modal>
  );
}
