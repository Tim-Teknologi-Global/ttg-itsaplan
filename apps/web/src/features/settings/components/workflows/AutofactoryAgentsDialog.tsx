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
import AgentKeyValue from '@/components/common/fields/AgentKeyValue';

export default function AutofactoryAgentsDialog({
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
  const [baseUrl, setBaseUrl] = useState('');
  const customProvider =
    !!baseUrl.trim() && baseUrl.trim().replace(/\/+$/, '') !== 'https://api.openai.com/v1';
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
        baseUrl: baseUrl.trim() || undefined,
        contextWindowTokens: fields.get('contextWindowTokens')
          ? Number(fields.get('contextWindowTokens'))
          : undefined,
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
          <DialogTitle>Autofactory</DialogTitle>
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
              <Label htmlFor="eve-model">{t('model')}</Label>
              <Input
                id="eve-model"
                name="model"
                dir="ltr"
                required
                maxLength={100}
                placeholder="gpt-4.1-mini"
              />
              <Label htmlFor="eve-base-url">{t('providerBaseUrl')}</Label>
              <Input
                id="eve-base-url"
                name="baseUrl"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                type="url"
                dir="ltr"
                maxLength={2048}
                placeholder="https://api.openai.com/v1"
              />
              <Label htmlFor="eve-context-window">{t('providerContextWindow')}</Label>
              <Input
                id="eve-context-window"
                name="contextWindowTokens"
                type="number"
                min={1}
                max={2147483647}
                step={1}
                required={customProvider}
                dir="ltr"
              />
              <Label htmlFor="eve-instructions">{t('instructions')}</Label>
              <Textarea
                id="eve-instructions"
                name="instructions"
                dir="auto"
                required
                maxLength={8000}
              />
              <Label htmlFor="eve-key">{t('apiKey')}</Label>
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
