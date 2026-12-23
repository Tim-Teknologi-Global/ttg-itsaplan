'use client';

import { useState } from 'react';
import {
  addEdge,
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useEveAgents } from '@/services/eveAgents.service';
import AutofactoryRunPanel from './AutofactoryRunPanel';
import type { EveWorkflowDraft, WorkflowNodeKind } from '@/lib/api/endpoints/eveWorkflowDraft';
import { useEveWorkflowDraft } from '@/services/eveWorkflowDraft.service';

const kinds = ['trigger', 'agent', 'model', 'mcp'] as const;
type CanvasNode = Node<{ label: string; kind: WorkflowNodeKind; value: string }>;

function Canvas({
  initial,
  teamId,
  saving,
  save,
}: {
  initial: EveWorkflowDraft;
  teamId: number;
  saving: boolean;
  save: (draft: EveWorkflowDraft) => void;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const { screenToFlowPosition } = useReactFlow();
  const [selected, setSelected] = useState('');
  const { agents } = useEveAgents(teamId);
  const agentOptions = agents.data ?? [];
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(
    initial.nodes.map(({ id, kind, value, x, y }) => ({
      id,
      position: { x, y },
      data: { kind, value, label: t(kind) },
    })),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    initial.edges.map((edge) => ({ ...edge, id: `${edge.source}:${edge.target}` })),
  );
  const node = nodes.find(({ id }) => id === selected);
  const draft = {
    nodes: nodes.map(({ id, position: { x, y }, data: { kind, value } }) => ({
      id,
      kind,
      value,
      x,
      y,
    })),
    edges: edges.map(({ source, target }) => ({ source, target })),
  };
  const manual = draft.nodes.find(({ kind, value }) => kind === 'trigger' && value === 'manual');
  const agent = draft.nodes.find(
    ({ kind, value }) => kind === 'agent' && agentOptions.some(({ id }) => id === value),
  );
  const canRun =
    !saving &&
    draft.nodes.length === 2 &&
    draft.edges.length === 1 &&
    !!manual &&
    !!agent &&
    draft.edges[0].source === manual.id &&
    draft.edges[0].target === agent.id &&
    JSON.stringify(draft) ===
      JSON.stringify({
        nodes: initial.nodes.map(({ id, kind, value, x, y }) => ({ id, kind, value, x, y })),
        edges: initial.edges.map(({ source, target }) => ({ source, target })),
      });

  function setValue(value: string) {
    setNodes((current) =>
      current.map((item) =>
        item.id === selected ? { ...item, data: { ...item.data, value } } : item,
      ),
    );
  }

  function add(
    kind: WorkflowNodeKind,
    position = { x: 30 + 35 * nodes.length, y: 40 + 35 * nodes.length },
  ) {
    if (nodes.length >= 50) return;
    const id = crypto.randomUUID();
    setNodes((current) => [
      ...current,
      { id, position, data: { kind, value: kind === 'trigger' ? 'manual' : '', label: t(kind) } },
    ]);
    setSelected(id);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {kinds.map((kind) => (
          <Button
            key={kind}
            variant="outline"
            disabled={nodes.length >= 50}
            draggable
            onDragStart={(event) =>
              event.dataTransfer.setData('application/autofactory-node', kind)
            }
            onClick={() => add(kind)}
          >
            {t(kind)}
          </Button>
        ))}
        <Button disabled={saving} onClick={() => save(draft)}>
          {common('save')}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('draftOnly')}</p>
      <div
        dir="ltr"
        className="h-[520px] rounded-md border bg-sidebar"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const kind = kinds.find(
            (value) => value === event.dataTransfer.getData('application/autofactory-node'),
          );
          if (kind) add(kind, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
        }}
      >
        <ReactFlow
          nodes={nodes.map((item) => {
            const { kind, value } = item.data;
            const name =
              kind === 'agent'
                ? agentOptions.find(({ id }) => id === value)?.name
                : kind === 'trigger' && value === 'manual'
                  ? t('manual')
                  : value;
            return {
              ...item,
              data: { ...item.data, label: name ? `${t(kind)}: ${name}` : t(kind) },
            };
          })}
          edges={edges}
          colorMode="system"
          fitView
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onSelectionChange={({ nodes: selectedNodes }) => setSelected(selectedNodes[0]?.id ?? '')}
          onConnect={(connection) => {
            if (connection.source !== connection.target && edges.length < 100)
              setEdges((current) => addEdge(connection, current));
          }}
        >
          <Background />
          <Controls />
        </ReactFlow>
      </div>
      {node && (
        <div className="space-y-2">
          <Label htmlFor="autofactory-node-value">{t(`${node.data.kind}Value`)}</Label>
          {node.data.kind === 'agent' ? (
            <Select
              value={agentOptions.some(({ id }) => id === node.data.value) ? node.data.value : ''}
              onValueChange={setValue}
            >
              <SelectTrigger id="autofactory-node-value">
                <SelectValue placeholder={t('chooseAgent')} />
              </SelectTrigger>
              <SelectContent>
                {agentOptions.map(({ id, name }) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id="autofactory-node-value"
              value={node.data.value}
              maxLength={200}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </div>
      )}
      <AutofactoryRunPanel teamId={teamId} canRun={canRun} />
    </div>
  );
}

export default function AutofactoryWorkflowCanvas({ teamId }: { teamId: number }) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const { draft, save } = useEveWorkflowDraft(teamId);
  if (!draft.data && draft.isError) return <p role="alert">{draft.error.message}</p>;
  if (!draft.data) return <p>{common('loading')}</p>;
  return (
    <ReactFlowProvider>
      <Canvas
        initial={draft.data}
        teamId={teamId}
        saving={save.isPending}
        save={(value) => save.mutate(value, { onSuccess: () => toast.success(t('saved')) })}
      />
    </ReactFlowProvider>
  );
}
