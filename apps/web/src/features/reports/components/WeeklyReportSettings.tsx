import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSaveWeeklySettings, useWeeklySettings } from '../services/manager-reports.service';

const weekdays = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

export default function WeeklyReportSettings({ teamId }: { teamId: number }) {
  const t = useTranslations('reports.manager');
  const query = useWeeklySettings(teamId);
  const mutation = useSaveWeeklySettings(teamId);
  const data = query.data;
  const selectClass = 'h-9 rounded-md border bg-background px-2';
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium">{t('settings')}</summary>
      <p className="my-2 text-sm text-muted-foreground">{t('meetingNote')}</p>
      {query.isError && <p role="alert">{query.error.message}</p>}
      {query.isPending && <p role="status">{t('loading')}</p>}
      {data && (
        <form
          className="space-y-4"
          key={JSON.stringify(data.settings)}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const workDays = form.getAll('workDays').map(Number);
            if (!workDays.length) {
              toast.error(t('chooseWorkDay'));
              return;
            }
            const memberMinutes = Object.fromEntries(
              data.people.flatMap(({ id }) => {
                const value = form.get(`capacity-${id}`);
                return value ? [[id, Number(value)]] : [];
              }),
            );
            mutation.mutate(
              {
                dailyMinutes: Number(form.get('dailyMinutes')),
                standupMinutes: Number(form.get('standupMinutes')),
                meetingMinutes: Number(form.get('meetingMinutes')),
                targetPercent: Number(form.get('targetPercent')),
                meetingDay: Number(form.get('meetingDay')),
                workDays,
                memberMinutes,
                excludedIds: form.getAll('exclude').map(String),
                availabilitySource:
                  form.get('availabilitySource') === 'bookings' ? 'bookings' : 'issues',
              },
              { onSuccess: () => toast.success(t('settingsSaved')) },
            );
          }}
        >
          <fieldset disabled={mutation.isPending} className="grid gap-3 sm:grid-cols-2">
            {(['dailyMinutes', 'standupMinutes', 'meetingMinutes', 'targetPercent'] as const).map(
              (key) => (
                <label key={key} className="grid gap-1 text-sm">
                  {t(key)}
                  <Input
                    name={key}
                    type="number"
                    required
                    min={key === 'dailyMinutes' ? 1 : 0}
                    max={key === 'targetPercent' ? 100 : 1440}
                    defaultValue={data.settings[key]}
                  />
                </label>
              ),
            )}
            <fieldset className="space-y-1 text-sm sm:col-span-2">
              <legend>{t('workDays')}</legend>
              <div className="flex flex-wrap gap-3">
                {weekdays.map((day, i) => (
                  <label key={day} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      name="workDays"
                      value={i}
                      defaultChecked={data.settings.workDays.includes(i)}
                    />
                    {t(day)}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1 text-sm">
              {t('meetingDay')}
              <select
                name="meetingDay"
                className={selectClass}
                defaultValue={data.settings.meetingDay}
              >
                {weekdays.map((day, i) => (
                  <option key={day} value={i}>
                    {t(day)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {t('availabilitySource')}
              <select
                name="availabilitySource"
                className={selectClass}
                defaultValue={data.settings.availabilitySource}
              >
                <option value="issues">{t('issues')}</option>
                <option value="bookings">{t('bookings')}</option>
              </select>
            </label>
            <fieldset className="space-y-2 text-sm sm:col-span-2">
              <legend className="font-medium">{t('memberSettings')}</legend>
              {data.people.map(({ id, name }) => (
                <div
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
                >
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="exclude"
                      value={id}
                      defaultChecked={data.settings.excludedIds.includes(id)}
                    />
                    <span dir="auto">{t('excludePerson', { name })}</span>
                  </label>
                  <Input
                    name={`capacity-${id}`}
                    aria-label={t('personMinutes', { name })}
                    className="w-28"
                    type="number"
                    min={1}
                    max={1440}
                    placeholder={String(data.settings.dailyMinutes)}
                    defaultValue={
                      Object.hasOwn(data.settings.memberMinutes, id)
                        ? data.settings.memberMinutes[id]
                        : undefined
                    }
                  />
                </div>
              ))}
            </fieldset>
          </fieldset>
          <Button type="submit" disabled={mutation.isPending}>
            {t('saveSettings')}
          </Button>
        </form>
      )}
    </details>
  );
}
