import postgres from 'postgres';
import type { SessionReader } from 'eve/sessions';

const url = process.env.WORKFLOW_POSTGRES_URL;
if (!url) throw new Error('Set WORKFLOW_POSTGRES_URL');
const sql = postgres(url, { max: 2, idle_timeout: 10 });

type Status = 'running' | 'completed' | 'failed' | 'cancelled';
type Run = { id: string; createdAt: Date; status: Status; output: string };

export function manualAgentId(draft: {
  nodes: { id: string; kind: string; value: string }[];
  edges: { source: string; target: string }[];
}) {
  const trigger = draft.nodes.find((node) => node.kind === 'trigger' && node.value === 'manual');
  const agent = draft.nodes.find((node) => node.kind === 'agent' && node.value);
  if (draft.nodes.length !== 2 || draft.edges.length !== 1 || !trigger || !agent) return;
  const [edge] = draft.edges;
  if (edge.source === trigger.id && edge.target === agent.id) return agent.value;
}

export async function createWorkflowRun(
  tenant: string,
  agentId: string,
  draft: Parameters<typeof sql.json>[0],
  workflowId: string,
) {
  return sql.begin(async (tx) => {
    const [workflow] =
      await tx`select id from eve.workflow where tenant = ${tenant} and id = ${workflowId} for update`;
    if (!workflow) return { status: 404 } as const;
    const [latest] = await tx<Run[]>`select id, created_at as "createdAt", status, output
      from eve.workflow_run where tenant = ${tenant} and workflow_id = ${workflowId}
      order by created_at desc, id desc limit 1`;
    if (latest?.status === 'running') return { status: 200, run: latest } as const;
    const [run] = await tx<
      Run[]
    >`insert into eve.workflow_run (id, tenant, agent_id, draft, workflow_id)
      select ${crypto.randomUUID()}, ${tenant}, id, ${sql.json(draft)}, ${workflowId}
      from eve.agent where tenant = ${tenant} and id::text = ${agentId}
      returning id, created_at as "createdAt", status, output`;
    return run ? ({ status: 202, run } as const) : ({ status: 400 } as const);
  });
}

export async function latestWorkflowRun(tenant: string, workflowId: string | null) {
  const [run] = await sql<(Run & { sessionId: string | null })[]>`
    select id, created_at as "createdAt", status, output, session_id as "sessionId"
    from eve.workflow_run where tenant = ${tenant}
      and (workflow_id = ${workflowId} or (${workflowId}::uuid is null and (
        workflow_id is null or workflow_id = (select imported_workflow_id from eve.workflow_draft where tenant = ${tenant})
      ))) order by created_at desc, id desc limit 1`;
  return run;
}

export async function attachWorkflowSession(tenant: string, id: string, sessionId: string) {
  await sql`update eve.workflow_run set session_id = ${sessionId} where tenant = ${tenant} and id = ${id}`;
}

export async function settleWorkflowRun(
  tenant: string,
  id: string,
  status: Exclude<Status, 'running'>,
  output = '',
) {
  await sql`update eve.workflow_run set status = ${status}, output = ${output}
    where tenant = ${tenant} and id = ${id} and status = 'running'`;
}

export async function readWorkflowOutcome(reader: SessionReader, signal: AbortSignal) {
  let output = '';
  for await (const event of reader.stream({ follow: false, signal })) {
    if (
      event.type === 'content.completed' &&
      event.data.kind === 'text' &&
      event.data.phase === 'reply'
    ) {
      output = (output + event.data.value).slice(0, 16_000);
    }
    if (event.type === 'turn.settled') {
      const status = event.data.outcome;
      if (status === 'completed') return { status, output } as const;
      if (status === 'cancelled') return { status, output: '' } as const;
      return { status: 'failed', output: '' } as const;
    }
    if (event.type === 'session.ended') return { status: 'failed', output: '' } as const;
  }
}
