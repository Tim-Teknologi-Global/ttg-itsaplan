'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import WeeklyManagerReport from './components/WeeklyManagerReport';
import DevelopmentManagerReport from './components/DevelopmentManagerReport';

export default function ManagerReports({ teams }: { teams: Team[] }) {
  const params = useSearchParams();
  const t = useTranslations('reports.manager');
  const [teamId, setTeamId] = useState<number>();
  const team = teams.find((team) => team.id === teamId) ?? teams[0];
  if (!team) return <p role="alert">{t('denied')}</p>;
  const report = params.get('report') === 'development' ? 'development' : 'weekly';
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          {t('team')}
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={team.id}
            onChange={(event) => setTeamId(Number(event.target.value))}
          >
            {teams.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <nav aria-label={t('tab')} className="flex flex-wrap gap-2">
          {(['weekly', 'development'] as const).map((kind) => {
            const query = new URLSearchParams(params);
            query.set('report', kind);
            return (
              <Link
                key={kind}
                href={`?${query}`}
                scroll={false}
                aria-current={report === kind ? 'page' : undefined}
                className="rounded-md border px-3 py-2 text-sm aria-[current=page]:bg-accent"
              >
                {t(kind)}
              </Link>
            );
          })}
        </nav>
      </div>
      {report === 'weekly' ? (
        <WeeklyManagerReport key={team.id} teamId={team.id} />
      ) : (
        <DevelopmentManagerReport key={team.id} teamId={team.id} />
      )}
    </section>
  );
}
