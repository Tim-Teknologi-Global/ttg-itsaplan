import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Modal from '@/components/common/overlay/Modal';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { TimesheetSettings } from '@/lib/api/endpoints/reports';
import {
  useDeleteTimesheetTemplate,
  useSaveTimesheetTemplate,
  useTimesheetTemplates,
} from '../services/reports.service';

export default function TimesheetTemplates({
  workspaceId,
  settings,
  onApply,
}: {
  workspaceId: number;
  settings: TimesheetSettings;
  onApply: (value: TimesheetSettings) => void;
}) {
  const t = useTranslations('reports.revision');
  const common = useTranslations('common');
  const templates = useTimesheetTemplates(workspaceId);
  const save = useSaveTimesheetTemplate(workspaceId);
  const remove = useDeleteTimesheetTemplate(workspaceId);
  const [id, setId] = useState<number>();
  const [action, setAction] = useState<'saveTemplate' | 'renameTemplate' | 'deleteTemplate'>();
  const selected = templates.data?.find((item) => item.id === id);
  const close = () => setAction(undefined);
  function submit(name: string, update: boolean) {
    save.mutate(
      {
        id: update ? selected?.id : undefined,
        name,
        filters: action === 'renameTemplate' && selected ? selected.filters : settings,
      },
      {
        onSuccess: (item) => {
          setId(item.id);
          close();
          toast.success(t('savedTemplate'));
        },
      },
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={t('savedFilters')}
        className="h-9 max-w-64 rounded-md border bg-background px-2 text-sm"
        value={selected?.id ?? ''}
        onChange={(event) => {
          const item = templates.data?.find((item) => item.id === Number(event.target.value));
          setId(item?.id);
          if (item) onApply(item.filters);
        }}
      >
        <option value="">{t('savedFilters')}</option>
        {templates.data?.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      <Button size="sm" variant="outline" onClick={() => setAction('saveTemplate')}>
        {t('saveTemplate')}
      </Button>
      {selected && (
        <>
          <Button
            size="sm"
            variant="outline"
            disabled={save.isPending}
            onClick={() => submit(selected.name, true)}
          >
            {t('updateTemplate')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAction('renameTemplate')}>
            {t('renameTemplate')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAction('deleteTemplate')}>
            {t('deleteTemplate')}
          </Button>
        </>
      )}
      {action === 'deleteTemplate' && selected && (
        <ConfirmDialog
          title={t(action)}
          confirmLabel={t(action)}
          onClose={close}
          onConfirm={async () => {
            await remove.mutateAsync(selected.id);
            setId(undefined);
            close();
            toast.success(t('deletedTemplate'));
          }}
        >
          {t('confirmTemplate')} {selected.name}
        </ConfirmDialog>
      )}
      {action && action !== 'deleteTemplate' && (
        <Modal title={t(action)} onClose={close}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit(
                String(new FormData(event.currentTarget).get('name')).trim(),
                action === 'renameTemplate',
              );
            }}
          >
            <label className="grid gap-1 text-sm">
              {t('templateName')}
              <Input
                name="name"
                required
                pattern=".*\S.*"
                maxLength={100}
                defaultValue={action === 'renameTemplate' ? selected?.name : ''}
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={close}>
                {common('cancel')}
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {common('save')}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
