import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Bot, Cpu, Plug, Plus, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';
import type { WorkflowNodeKind } from '@/lib/api/endpoints/eveWorkflowDraft';

const icons = { trigger: Zap, agent: Bot, model: Cpu, mcp: Plug };
export type AutofactoryNode = Node<{
  kind: WorkflowNodeKind;
  title: string;
  summary: string;
  needsSetup: boolean;
  connect?: () => void;
}>;

export default function AutofactoryNodeCard({ data, selected }: NodeProps<AutofactoryNode>) {
  const t = useTranslations('sections.autofactory');
  const Icon = icons[data.kind];
  return (
    <div
      className={`flex min-h-[88px] w-60 gap-3 rounded-xl bg-card px-4 py-3 text-card-foreground shadow-sm ring-1 ${selected ? 'ring-primary' : 'ring-border'}`}
    >
      {data.kind !== 'trigger' && <Handle type="target" position={Position.Left} />}
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
        <Icon size={16} aria-hidden />
      </span>
      <div className="min-w-0 grow text-sm">
        <p dir="auto" className="truncate text-start font-medium">
          {data.title}
        </p>
        <p dir="auto" className="truncate text-start text-muted-foreground" title={data.summary}>
          {data.summary}
        </p>
        {data.needsSetup && <p className="text-start text-xs text-warning">{t('needsSetup')}</p>}
      </div>
      {data.kind === 'trigger' && <Handle type="source" position={Position.Right} />}
      {data.connect && (
        <Button
          size="icon-sm"
          variant="outline"
          className="nodrag nopan absolute top-1/2 left-full ms-3 -translate-y-1/2 rounded-full"
          aria-label={t('connectStep')}
          title={t('connectStep')}
          onClick={(event) => {
            event.stopPropagation();
            data.connect?.();
          }}
        >
          <Plus />
        </Button>
      )}
    </div>
  );
}
