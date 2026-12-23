import postgres from 'postgres';

const url = process.env.WORKFLOW_POSTGRES_URL;
if (!url) throw new Error('Set WORKFLOW_POSTGRES_URL');
const sql = postgres(url, { max: 2, idle_timeout: 10 });

export function validWorkflowDraft(input: unknown) {
  if (!input || typeof input !== 'object') return false;
  const { nodes, edges } = input as Record<string, unknown>;
  if (!Array.isArray(nodes) || !Array.isArray(edges) || nodes.length > 50 || edges.length > 100)
    return false;
  const ids = new Set<string>();
  for (const node of nodes) {
    if (
      !node ||
      typeof node.id !== 'string' ||
      !/^[\w-]{1,64}$/.test(node.id) ||
      ids.has(node.id) ||
      !['trigger', 'agent', 'model', 'mcp'].includes(node.kind) ||
      typeof node.value !== 'string' ||
      node.value.length > 200 ||
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y)
    )
      return false;
    ids.add(node.id);
  }
  const connections = new Set<string>();
  for (const edge of edges) {
    if (!edge || edge.source === edge.target || !ids.has(edge.source) || !ids.has(edge.target))
      return false;
    const pair = `${edge.source}:${edge.target}`;
    if (connections.has(pair)) return false;
    connections.add(pair);
  }
  return true;
}

export async function workflowDraft(tenant: string) {
  const [row] = await sql`select draft from eve.workflow_draft where tenant = ${tenant}`;
  return row?.draft ?? { nodes: [], edges: [] };
}

export async function saveWorkflowDraft(tenant: string, draft: Parameters<typeof sql.json>[0]) {
  await sql`insert into eve.workflow_draft (tenant, draft) values (${tenant}, ${sql.json(draft)})
    on conflict (tenant) do update set draft = excluded.draft`;
}
