import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { decryptSecret, encryptSecret, type EncryptedSecret } from '@repo/crypto';
import postgres from 'postgres';
import { DEFAULT_BASE_URL, providerBaseUrl } from './provider';

const url = process.env.WORKFLOW_POSTGRES_URL;
if (!url) throw new Error('Set WORKFLOW_POSTGRES_URL');
const sql = postgres(url, { max: 3, idle_timeout: 10 });

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function createAgent(tenant: string, input: Record<string, unknown>) {
  const { name, instructions, model, apiKey, contextWindowTokens } = input;
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 80 ||
    typeof instructions !== 'string' ||
    !instructions.trim() ||
    instructions.length > 8000 ||
    typeof model !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model) ||
    typeof apiKey !== 'string' ||
    !/^\S{1,4096}$/.test(apiKey)
  )
    return null;

  const baseUrl = await providerBaseUrl(input.baseUrl);
  if (!baseUrl || (baseUrl !== DEFAULT_BASE_URL && contextWindowTokens === undefined)) return null;
  if (
    contextWindowTokens !== undefined &&
    (typeof contextWindowTokens !== 'number' ||
      !Number.isInteger(contextWindowTokens) ||
      contextWindowTokens < 1 ||
      contextWindowTokens > 2_147_483_647)
  )
    return null;
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const credential = encryptSecret(apiKey);
  await sql`insert into eve.agent (id, tenant, name, model, instructions, credential, token_hash, base_url, context_window_tokens)
    values (${id}, ${tenant}, ${name}, ${model}, ${instructions}, ${sql.json({ ...credential })}, ${digest(token)}, ${baseUrl}, ${contextWindowTokens ?? null})`;
  return { id, name, model, token };
}

export async function listAgents(tenant: string) {
  return sql`select id, name, model from eve.agent where tenant = ${tenant} order by name, id`;
}

export async function removeAgent(tenant: string, id: string) {
  const result = await sql`delete from eve.agent where tenant = ${tenant} and id::text = ${id}`;
  return result.count > 0;
}

export async function authenticate(token: string) {
  const [row] = await sql<
    { id: string }[]
  >`select id from eve.agent where token_hash = ${digest(token)}`;
  return row?.id;
}

export async function profile(id?: string) {
  if (!id) throw new Error('Missing Eve agent identity');
  const [row] = await sql<
    { model: string; instructions: string; baseUrl: string; contextWindowTokens: number | null }[]
  >`
    select model, instructions, base_url as "baseUrl", context_window_tokens as "contextWindowTokens" from eve.agent where id = ${id}`;
  if (!row) throw new Error('Eve agent is unavailable');
  return row;
}

export async function providerToken(id: string) {
  const [row] = await sql<{ credential: EncryptedSecret }[]>`
    select credential from eve.agent where id = ${id}`;
  if (!row) throw new Error('Eve credential is unavailable');
  return decryptSecret(row.credential);
}
