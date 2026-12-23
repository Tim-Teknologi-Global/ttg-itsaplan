import { useRef, useState } from 'react';
import type { Edge, Node, OnNodesChange } from '@xyflow/react';
import type { EveWorkflowDraft } from '@/lib/api/endpoints/eveWorkflowDraft';

export function useAutofactoryGraph(initial: EveWorkflowDraft) {
  const [draft, setDraft] = useState(initial);
  const [past, setPast] = useState<EveWorkflowDraft[]>([]);
  const [future, setFuture] = useState<EveWorkflowDraft[]>([]);
  const dragStart = useRef<EveWorkflowDraft | null>(null);
  function remember(value: EveWorkflowDraft) {
    setPast((previous) => [...previous.slice(-29), value]);
    setFuture([]);
  }
  function change(value: EveWorkflowDraft) {
    remember(draft);
    setDraft(value);
  }
  const onNodesChange: OnNodesChange = (changes) => {
    const positions = changes.filter((item) => item.type === 'position');
    if (!positions.length) return;
    const next = {
      ...draft,
      nodes: draft.nodes.map((node) => {
        const position = positions.find(({ id }) => id === node.id)?.position;
        return position ? { ...node, ...position } : node;
      }),
    };
    if (positions.some(({ dragging }) => dragging)) {
      dragStart.current ??= draft;
      setDraft(next);
    } else if (dragStart.current) {
      remember(dragStart.current);
      dragStart.current = null;
      setDraft(next);
    } else {
      change(next);
    }
  };
  function remove(nodes: Pick<Node, 'id'>[], edges: Pick<Edge, 'id'>[] = []) {
    const deletedNodes = new Set(nodes.map(({ id }) => id));
    const deletedEdges = new Set(edges.map(({ id }) => id));
    change({
      nodes: draft.nodes.filter(({ id }) => !deletedNodes.has(id)),
      edges: draft.edges.filter(
        ({ source, target }) =>
          !deletedNodes.has(source) &&
          !deletedNodes.has(target) &&
          !deletedEdges.has(`${source}:${target}`),
      ),
    });
  }
  return {
    draft,
    replace(value: EveWorkflowDraft) {
      setDraft(value);
      setPast([]);
      setFuture([]);
    },
    change,
    onNodesChange,
    remove,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo: () => {
      const value = past.at(-1);
      if (!value) return;
      setPast(past.slice(0, -1));
      setFuture([draft, ...future]);
      setDraft(value);
    },
    redo: () => {
      const [value, ...next] = future;
      if (!value) return;
      setFuture(next);
      setPast([...past, draft]);
      setDraft(value);
    },
  };
}

export function workflowDraftKey({ nodes, edges }: EveWorkflowDraft) {
  return JSON.stringify({
    nodes: nodes.map(({ id, kind, value, x, y }) => [id, kind, value, x, y]),
    edges: edges.map(({ source, target }) => [source, target]),
  });
}
