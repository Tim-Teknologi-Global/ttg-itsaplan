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

export async function workflowDraft(tenant: string, id?: string) {
  if (id) {
    const [row] = await sql`select draft from eve.workflow where tenant = ${tenant} and id = ${id}`;
    return row?.draft;
  }
  const [row] = await sql`select draft from eve.workflow_draft where tenant = ${tenant}`;
  return row?.draft ?? { nodes: [], edges: [] };
}

export async function listWorkflows(tenant: string) {
  return sql`select id, name, updated_at as "updatedAt" from eve.workflow where tenant = ${tenant} order by updated_at desc, id`;
}

export async function createWorkflow(
  tenant: string,
  name: string,
  draft = { nodes: [], edges: [] },
) {
  const [row] = await sql`insert into eve.workflow (id, tenant, name, draft)
    values (${crypto.randomUUID()}, ${tenant}, ${name}, ${sql.json(draft)}) returning id, name, updated_at as "updatedAt"`;
  return row;
}

export async function updateWorkflowName(tenant: string, id: string, name: string) {
  const [row] =
    await sql`update eve.workflow set name = ${name}, updated_at = now() where tenant = ${tenant} and id = ${id} returning id, name, updated_at as "updatedAt"`;
  return row;
}

export async function removeWorkflow(tenant: string, id: string) {
  const [row] =
    await sql`delete from eve.workflow where tenant = ${tenant} and id = ${id} returning id`;
  return !!row;
}

export async function saveWorkflowDraft(
  tenant: string,
  draft: Parameters<typeof sql.json>[0],
  id?: string,
) {
  if (id) {
    const result =
      await sql`update eve.workflow set draft = ${sql.json(draft)}, updated_at = now() where tenant = ${tenant} and id = ${id}`;
    return result.count > 0;
  }
  await sql`insert into eve.workflow_draft (tenant, draft) values (${tenant}, ${sql.json(draft)})
    on conflict (tenant) do update set draft = excluded.draft`;
  return true;
}
