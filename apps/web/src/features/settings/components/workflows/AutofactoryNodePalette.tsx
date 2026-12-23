import { useState } from 'react';
import { Bot, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export const paletteKinds = ['trigger', 'agent'] as const;
export const nodeTransferType = 'application/autofactory-node';

export default function AutofactoryNodePalette({
  full,
  add,
}: {
  full: boolean;
  add: (kind: (typeof paletteKinds)[number]) => void;
}) {
  const t = useTranslations('sections.autofactory');
  const [search, setSearch] = useState('');
  const manual = t('manual');
  const agent = t('agent');
  const matches = (name: string) =>
    name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  return (
    <aside
      className="w-36 shrink-0 space-y-2 overflow-auto border-e bg-card p-3 xl:w-52"
      aria-label={t('nodePalette')}
    >
      <Input
        className="h-8"
        aria-label={t('searchNodes')}
        placeholder={t('searchNodes')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {(
        [
          { kind: 'trigger', label: manual, heading: t('triggersGroup'), Icon: Zap },
          { kind: 'agent', label: agent, heading: t('stepsGroup'), Icon: Bot },
        ] as const
      )
        .filter(({ label, heading }) => matches(label) || matches(heading))
        .map(({ kind, label, heading, Icon }) => (
          <div key={kind}>
            <h2 className="px-2 pt-1 text-xs font-medium text-muted-foreground uppercase">
              {heading}
            </h2>
            <Button
              className="w-full justify-start"
              variant="ghost"
              draggable
              disabled={full}
              onDragStart={(event) => event.dataTransfer.setData(nodeTransferType, kind)}
              onClick={() => add(kind)}
            >
              <Icon />
              {label}
            </Button>
          </div>
        ))}
    </aside>
  );
}
