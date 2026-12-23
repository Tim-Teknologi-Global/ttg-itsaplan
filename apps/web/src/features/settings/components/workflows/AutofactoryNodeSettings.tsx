import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { EveWorkflowDraft } from '@/lib/api/endpoints/eveWorkflowDraft';

export default function AutofactoryNodeSettings({
  node,
  agents,
  setValue,
  close,
  remove,
}: {
  node: EveWorkflowDraft['nodes'][number];
  agents: { id: string; name: string }[];
  setValue: (value: string) => void;
  close: () => void;
  remove: () => void;
}) {
  const t = useTranslations('sections.autofactory');
  const supported = node.kind === 'agent' || (node.kind === 'trigger' && node.value === 'manual');
  return (
    <aside className="w-[clamp(12rem,26vw,23.75rem)] shrink-0 space-y-4 overflow-auto border-s bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{t('nodeSettings')}</h2>
        <Button variant="ghost" size="icon-sm" aria-label={t('closeSettings')} onClick={close}>
          <X />
        </Button>
      </div>
      <p className="text-sm font-medium">{t(node.kind)}</p>
      {node.kind === 'agent' ? (
        <div className="space-y-2">
          <Label htmlFor="autofactory-agent">{t('agentValue')}</Label>
          <Select
            value={agents.some(({ id }) => id === node.value) ? node.value : ''}
            onValueChange={setValue}
          >
            <SelectTrigger className="w-full" id="autofactory-agent">
              <SelectValue placeholder={t('chooseAgent')} />
            </SelectTrigger>
            <SelectContent>
              {agents.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  <span dir="auto">{name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!agents.length && (
            <p className="text-sm text-muted-foreground">{t('noAgentsForWorkflow')}</p>
          )}
        </div>
      ) : supported ? (
        <p className="text-sm text-muted-foreground">{t('manualHint')}</p>
      ) : (
        <>
          <p className="text-sm text-warning">{t('legacyNodeHint')}</p>
          <p dir="auto" className="text-sm break-words">
            {node.value}
          </p>
          {node.kind === 'trigger' && (
            <Button variant="outline" onClick={() => setValue('manual')}>
              {t('useManualTrigger')}
            </Button>
          )}
        </>
      )}
      <Button variant="outline" onClick={remove}>
        {t('deleteNode')}
      </Button>
    </aside>
  );
}
