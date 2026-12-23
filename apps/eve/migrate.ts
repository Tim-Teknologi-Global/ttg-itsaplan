import postgres from 'postgres';

const url = process.env.WORKFLOW_POSTGRES_URL;
if (!url) throw new Error('Set WORKFLOW_POSTGRES_URL');
const sql = postgres(url);
try {
  await sql`create schema if not exists eve`;
  await sql`create table if not exists eve.agent (
    id uuid primary key,
    tenant text not null,
    name text not null,
    model text not null,
    instructions text not null,
    credential jsonb not null,
    token_hash text unique not null
  )`;
  await sql`alter table eve.agent add column if not exists base_url text not null default 'https://api.openai.com/v1'`;
  await sql`alter table eve.agent add column if not exists context_window_tokens integer check (context_window_tokens > 0)`;
  await sql`create table if not exists eve.workflow_draft (
    tenant text primary key,
    draft jsonb not null
  )`;
  await sql`create table if not exists eve.workflow (
    id uuid primary key,
    tenant text not null,
    name text not null,
    draft jsonb not null,
    created_at timestamptz not null default now()
  )`;
  await sql`alter table eve.workflow add column if not exists updated_at timestamptz not null default now()`;
  await sql`alter table eve.workflow add column if not exists draft_revision uuid not null default gen_random_uuid()`;
  await sql`create index if not exists workflow_tenant on eve.workflow (tenant, created_at, id)`;
  await sql`create table if not exists eve.workflow_run (
    id uuid primary key,
    tenant text not null,
    agent_id uuid not null,
    draft jsonb not null,
    created_at timestamptz not null default now(),
    session_id text,
    status text not null default 'running',
    output text not null default ''
  )`;
  await sql`create index if not exists workflow_run_latest on eve.workflow_run (tenant, created_at desc, id desc)`;
  await sql`alter table eve.workflow_run add column if not exists workflow_id uuid`;
  await sql`create index if not exists workflow_run_by_workflow on eve.workflow_run (tenant, workflow_id, created_at desc, id desc)`;
  await sql.begin(async (tx) => {
    await tx`alter table eve.workflow_draft add column if not exists imported_workflow_id uuid`;
    await tx`with imported as (
      update eve.workflow_draft set imported_workflow_id = gen_random_uuid()
      where imported_workflow_id is null returning tenant, draft, imported_workflow_id
    ) insert into eve.workflow (id, tenant, name, draft)
      select imported_workflow_id, tenant, 'Workflow', draft from imported`;
    await tx`update eve.workflow_run r set workflow_id = d.imported_workflow_id
      from eve.workflow_draft d where r.tenant = d.tenant and r.workflow_id is null`;
  });
} finally {
  await sql.end();
}
