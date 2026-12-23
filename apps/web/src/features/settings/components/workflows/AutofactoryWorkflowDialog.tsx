import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function AutofactoryWorkflowDialog({
  action,
  name,
  busy,
  onClose,
  submit,
}: {
  action: 'create' | 'rename' | 'duplicate' | 'delete';
  name: string;
  busy: boolean;
  onClose: () => void;
  submit: (name: string) => void;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const [value, setValue] = useState(
    action === 'duplicate' ? t('workflowCopy', { name }).slice(0, 200) : name,
  );
  const deleting = action === 'delete';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && (deleting || value.trim())) submit(value.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {action === 'create' ? t('newWorkflow') : t(`workflowAction.${action}`)}
            </DialogTitle>
            {deleting && (
              <DialogDescription>{t('confirmWorkflowDelete', { name })}</DialogDescription>
            )}
          </DialogHeader>
          {!deleting && (
            <div className="space-y-2">
              <Label htmlFor="workflow-name">{t('workflowName')}</Label>
              <Input
                id="workflow-name"
                dir="auto"
                maxLength={200}
                required
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button
              disabled={busy || (!deleting && !value.trim())}
              variant={deleting ? 'destructive' : 'default'}
            >
              {deleting ? t('workflowAction.delete') : common('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
