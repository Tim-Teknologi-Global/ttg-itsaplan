'use client';

import { useEffect, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type OnConnect,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { PanelLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { EveWorkflowDraft } from '@/lib/api/endpoints/eveWorkflowDraft';
import AutofactoryNodeCard from './AutofactoryNodeCard';
import AutofactoryNodePalette, { nodeTransferType, paletteKinds } from './AutofactoryNodePalette';
import AutofactoryNodeSettings from './AutofactoryNodeSettings';
import type { useAutofactoryGraph } from './useAutofactoryGraph';

const nodeTypes = { workflow: AutofactoryNodeCard };
const edgeOptions = { type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed } };

export default function AutofactoryWorkflowCanvas({
  graph,
  agents,
}: {
  graph: ReturnType<typeof useAutofactoryGraph>;
  agents: { id: string; name: string }[];
}) {
  const t = useTranslations('sections.autofactory');
  const { resolvedTheme } = useTheme();
  const { screenToFlowPosition, getViewport, fitView } = useReactFlow();
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!surface) return;
    const resize = new ResizeObserver(() => {
      void fitView({ maxZoom: 1, padding: 0.2 });
    });
    resize.observe(surface);
    return () => resize.disconnect();
  }, [surface, fitView]);
  const [palette, setPalette] = useState(true);
  const [selected, setSelected] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [selectedEdges, setSelectedEdges] = useState<string[]>([]);
  const [measured, setMeasured] = useState<Record<string, Node['measured']>>({});
  const { draft, change, onNodesChange, remove } = graph;
  const node = draft.nodes.find(({ id }) => id === selected);
  const nodes: Node[] = draft.nodes.map(({ id, kind, value, x, y }) => {
    const agent = agents.find((entry) => entry.id === value);
    const supported = kind === 'agent' ? !!agent : kind === 'trigger' && value === 'manual';
    return {
      id,
      type: 'workflow',
      position: { x, y },
      measured: measured[id],
      selected: selection.includes(id),
      data: {
        kind,
        title: kind === 'trigger' && supported ? t('manual') : t(kind),
        summary:
          kind === 'agent'
            ? (agent?.name ?? t('chooseAgent'))
            : supported
              ? t('manualCardSummary')
              : t('legacyNodeSummary'),
        needsSetup: !supported,
        connect:
          kind === 'trigger' &&
          supported &&
          draft.nodes.length < 50 &&
          draft.edges.length < 100 &&
          !draft.edges.some(({ source }) => source === id)
            ? () => add('agent', undefined, { id, kind, value, x, y })
            : undefined,
      },
    };
  });
  const edges: Edge[] = draft.edges.map((edge) => ({
    ...edge,
    id: `${edge.source}:${edge.target}`,
    selected: selectedEdges.includes(`${edge.source}:${edge.target}`),
  }));

  function add(
    kind: (typeof paletteKinds)[number],
    at?: { x: number; y: number },
    source?: EveWorkflowDraft['nodes'][number],
  ) {
    if (draft.nodes.length >= 50) return;
    const id = crypto.randomUUID();
    const viewport = getViewport();
    const position =
      at ??
      (source
        ? { x: source.x + 320, y: source.y }
        : {
            x: (48 - viewport.x) / viewport.zoom + (kind === 'agent' ? 320 : 0),
            y: (72 - viewport.y) / viewport.zoom + draft.nodes.length * 16,
          });
    change({
      nodes: [
        ...draft.nodes,
        {
          id,
          kind,
          value: kind === 'trigger' ? 'manual' : '',
          x: Math.round(position.x / 16) * 16,
          y: Math.round(position.y / 16) * 16,
        },
      ],
      edges: source ? [...draft.edges, { source: source.id, target: id }] : draft.edges,
    });
    setSelected(id);
    setSelection([id]);
  }

  const onConnect: OnConnect = ({ source, target }) => {
    const from = draft.nodes.find(({ id }) => id === source);
    const to = draft.nodes.find(({ id }) => id === target);
    if (
      from?.kind !== 'trigger' ||
      from.value !== 'manual' ||
      to?.kind !== 'agent' ||
      draft.edges.some((edge) => edge.source === source || edge.target === target)
    ) {
      toast.error(t('invalidConnection'));
      return;
    }
    change({
      ...draft,
      edges: [...draft.edges, { source, target }],
    });
  };

  return (
    <div className="flex min-h-0 grow overflow-hidden">
      {palette && <AutofactoryNodePalette full={nodes.length >= 50} add={add} />}
      <div
        dir="ltr"
        ref={setSurface}
        className="min-w-0 grow bg-background"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes(nodeTransferType)) event.preventDefault();
        }}
        onDrop={(event) => {
          const kind = paletteKinds.find(
            (value) => value === event.dataTransfer.getData(nodeTransferType),
          );
          if (kind) {
            event.preventDefault();
            add(kind, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
          }
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          defaultEdgeOptions={edgeOptions}
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          fitView
          fitViewOptions={{ maxZoom: 1 }}
          snapToGrid
          snapGrid={[16, 16]}
          onEdgesChange={(changes) => {
            const changed = changes.filter((event) => event.type === 'select');
            if (changed.length)
              setSelectedEdges((current) => [
                ...current.filter((id) => !changed.some((event) => event.id === id)),
                ...changed.filter((event) => event.selected).map(({ id }) => id),
              ]);
          }}
          onNodesChange={(changes) => {
            const dimensions = changes.filter((change) => change.type === 'dimensions');
            if (dimensions.length) {
              setMeasured((current) => {
                const next = { ...current };
                for (const { id, dimensions: size } of dimensions) {
                  if (size) next[id] = size;
                }
                return next;
              });
            }
            onNodesChange(changes);
            const changed = changes.filter((event) => event.type === 'select');
            if (changed.length)
              setSelection((current) => [
                ...current.filter((id) => !changed.some((event) => event.id === id)),
                ...changed.filter((event) => event.selected).map(({ id }) => id),
              ]);
          }}
          onConnect={onConnect}
          onDelete={({ nodes, edges }) => remove(nodes, edges)}
          onNodeClick={(_, item) => setSelected(item.id)}
          onPaneClick={() => setSelected('')}
          onSelectionChange={({ nodes }) => {
            if (nodes.length === 1) setSelected(nodes[0].id);
          }}
        >
          <Background gap={16} size={1} color="var(--border)" />
          <Controls />
          <MiniMap pannable zoomable className="!hidden 2xl:!block" />
          <Panel position="top-left" className="flex gap-2">
            <Button
              variant="outline"
              size="icon-sm"
              aria-pressed={palette}
              aria-label={t('nodePalette')}
              onClick={() => setPalette(!palette)}
            >
              <PanelLeft />
            </Button>
          </Panel>
          {!nodes.length && (
            <Panel
              position="top-center"
              className="mt-14 rounded-lg bg-card p-3 text-sm text-muted-foreground"
            >
              {t('emptyCanvas')}
            </Panel>
          )}
        </ReactFlow>
      </div>
      {node && (
        <AutofactoryNodeSettings
          node={node}
          agents={agents}
          close={() => setSelected('')}
          setValue={(value) =>
            change({
              ...draft,
              nodes: draft.nodes.map((item) => (item.id === node.id ? { ...item, value } : item)),
            })
          }
          remove={() => remove([node])}
        />
      )}
    </div>
  );
}
