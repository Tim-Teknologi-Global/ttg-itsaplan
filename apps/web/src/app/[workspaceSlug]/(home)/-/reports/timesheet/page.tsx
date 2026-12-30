import { redirect } from 'next/navigation';
import { homeSectionPath } from '@/utils/paths';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceSlug } = await params;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') query.append(key, value);
    else for (const item of value ?? []) query.append(key, item);
  }
  redirect(`${homeSectionPath(workspaceSlug, 'reports')}${query.size ? `?${query}` : ''}`);
}
