import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Modal from '@/components/common/overlay/Modal';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  plannerEventTypes,
  type PlannerEvent,
  type PlannerEventInput,
} from '@/lib/api/endpoints/reports';
import { usePlannerEventActions } from '@/services/plannerEvents.service';

export default function PlannerEventDialog({
  workspaceId,
  event,
  initialType = 'day_off',
  day,
  userId,
  people,
  onClose,
}: {
  workspaceId: number;
  event?: PlannerEvent;
  initialType?: PlannerEventInput['type'];
  day: string;
  userId: string;
  people?: { userId: string; name: string }[];
  onClose: () => void;
}) {
  const t = useTranslations('reports.planner.events');
  const common = useTranslations('common');
  const [input, setInput] = useState<PlannerEventInput>(
    event ?? {
      userId,
      type: initialType,
      title: '',
      startDate: day,
      endDate: day,
      minutesPerDay: null,
    },
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { save, remove } = usePlannerEventActions(workspaceId, event?.id);
  const busy = save.isPending || remove.isPending;
  const peopleOptions = [...(people ?? [])];
  if (event?.userId && !peopleOptions.some((person) => person.userId === event.userId))
    peopleOptions.push({ userId: event.userId, name: event.userName ?? event.userId });
  const update = (patch: Partial<PlannerEventInput>) =>
    setInput((current) => ({ ...current, ...patch }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { userId, type, title, startDate, endDate, minutesPerDay } = input;
    save.mutate(
      { userId, type, title, startDate, endDate, minutesPerDay },
      {
        onSuccess: () => {
          toast.success(t('saved'));
          onClose();
        },
      },
    );
  };

  if (event && confirmDelete) {
    return (
      <ConfirmDialog
        title={t('remove')}
        confirmLabel={t('remove')}
        onClose={() => {
          if (!remove.isPending) setConfirmDelete(false);
        }}
        onConfirm={async () => {
          await remove.mutateAsync(event.id);
          toast.success(t('deleted'));
          onClose();
        }}
      >
        {t('confirmDelete')}
      </ConfirmDialog>
    );
  }

  return (
    <Modal
      title={t(event ? 'edit' : 'create')}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="space-y-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm">
          {t('type')}
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={input.type}
            onChange={(e) => {
              const type = e.target.value as PlannerEventInput['type'];
              update({
                type,
                userId: type === 'holiday' ? input.userId : (input.userId ?? userId),
                title: type === 'sick_leave' ? '' : input.title,
                minutesPerDay: type === 'note' ? null : input.minutesPerDay,
              });
            }}
          >
            {plannerEventTypes.map((type) => (
              <option key={type} value={type}>
                {t(type)}
              </option>
            ))}
          </select>
        </label>
        {people && (
          <label className="grid gap-1 text-sm">
            {t('person')}
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={input.userId ?? ''}
              onChange={(e) => update({ userId: e.target.value || null })}
            >
              {input.type === 'holiday' && <option value="">{t('everyone')}</option>}
              {peopleOptions.map((person) => (
                <option key={person.userId} value={person.userId}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {input.type !== 'sick_leave' && (
          <label className="grid gap-1 text-sm">
            {t('title')}
            <Input
              dir="auto"
              value={input.title}
              placeholder={t(input.type)}
              maxLength={200}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm">
            {t('startDate')}
            <Input
              type="date"
              required
              value={input.startDate}
              onChange={(e) =>
                update({
                  startDate: e.target.value,
                  endDate: input.endDate < e.target.value ? e.target.value : input.endDate,
                })
              }
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            {t('endDate')}
            <Input
              type="date"
              required
              min={input.startDate}
              value={input.endDate}
              onChange={(e) => update({ endDate: e.target.value })}
            />
          </label>
        </div>
        {input.type !== 'note' && (
          <label className="grid gap-1 text-sm">
            {t('minutesPerDay')}
            <Input
              type="number"
              min={1}
              max={1440}
              placeholder={t('allDay')}
              value={input.minutesPerDay ?? ''}
              onChange={(e) =>
                update({ minutesPerDay: e.target.value === '' ? null : Number(e.target.value) })
              }
            />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {event && (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              {t('remove')}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button type="submit" disabled={busy}>
            {common('save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
