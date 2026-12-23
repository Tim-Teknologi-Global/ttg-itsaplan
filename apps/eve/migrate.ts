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
} finally {
  await sql.end();
}
