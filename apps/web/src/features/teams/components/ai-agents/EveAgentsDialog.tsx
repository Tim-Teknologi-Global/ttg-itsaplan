import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { createEveAgent, type EveAgent } from '@/lib/api/endpoints/eveAgents';
import { useEveAgents } from '@/services/eveAgents.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import AgentKeyValue from './AgentKeyValue';

export default function EveAgentsDialog({
  teamId,
  onClose,
}: {
  teamId: number;
  onClose: () => void;
}) {
  const t = useTranslations('teams.agents');
  const common = useTranslations('common');
  const { agents, remove } = useEveAgents(teamId);
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<EveAgent | null>(null);

  // Keep both credentials out of the mutation cache.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const result = await createEveAgent(teamId, {
        name: String(fields.get('name')).trim(),
        model: String(fields.get('model')).trim(),
        instructions: String(fields.get('instructions')).trim(),
        apiKey: String(fields.get('apiKey')).trim(),
      });
      setToken(result.token);
      void agents.refetch();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Eve</DialogTitle>
        </DialogHeader>
        {token ? (
          <div className="space-y-3">
            <p>{t('keyWarning')}</p>
            <AgentKeyValue apiKey={token} />
          </div>
        ) : agents.isError ? (
          <p role="alert">{agents.error.message}</p>
        ) : agents.isPending ? (
          <p>{common('loading')}</p>
        ) : (
          <>
            <ul className="space-y-2">
              {agents.data.map((agent) => (
                <li key={agent.id} className="flex items-center justify-between gap-2">
                  <span dir="auto" className="break-all">
                    {agent.name}{' '}
                    <span dir="ltr" className="text-muted-foreground">
                      ({agent.model})
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={common('delete')}
                    onClick={() => setDeleting(agent)}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            <form className="space-y-3" onSubmit={submit}>
              <Label htmlFor="eve-name">{common('name')}</Label>
              <Input id="eve-name" name="name" dir="auto" required maxLength={80} />
              <Label htmlFor="eve-model">OpenAI · {t('model')}</Label>
              <Input
                id="eve-model"
                name="model"
                dir="ltr"
                required
                maxLength={100}
                placeholder="gpt-4.1-mini"
              />
              <Label htmlFor="eve-instructions">{t('instructions')}</Label>
              <Textarea
                id="eve-instructions"
                name="instructions"
                dir="auto"
                required
                maxLength={8000}
              />
              <Label htmlFor="eve-key">OpenAI · {t('apiKey')}</Label>
              <Input
                id="eve-key"
                name="apiKey"
                dir="ltr"
                required
                type="password"
                autoComplete="new-password"
                maxLength={4096}
              />
              <Button type="submit" disabled={saving}>
                <Plus />
                {t('newAgent')}
              </Button>
            </form>
          </>
        )}
        {deleting && (
          <ConfirmDialog
            title={common('delete')}
            confirmLabel={common('delete')}
            onClose={() => setDeleting(null)}
            onConfirm={async () => {
              await remove.mutateAsync(deleting.id);
              setDeleting(null);
            }}
          >
            <span dir="auto">{deleting.name}</span>
          </ConfirmDialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
