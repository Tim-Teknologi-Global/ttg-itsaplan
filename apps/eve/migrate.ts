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
} finally {
  await sql.end();
}
