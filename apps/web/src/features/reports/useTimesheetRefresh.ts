'use client';

import { useEffect, useRef } from 'react';
import { useSyncSubscribe, type ScopeWatcher } from '@/context/syncContext';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import type { TimesheetQuery } from '@/lib/api/endpoints/reports';

export function useTimesheetRefresh(
  projectIds: number[],
  workspaceId: number,
  query: TimesheetQuery,
  canViewAll: boolean,
  enabled: boolean,
) {
  const subscribe = useSyncSubscribe();
  const watchers = useRef<ScopeWatcher[]>([]);
  const targets = [
    qk.reportsTimesheet(workspaceId, query, canViewAll),
    qk.reportsAuthors(workspaceId, query.from, query.to),
  ];
  const scopeIds = projectIds.join(',');
  useEffect(() => {
    if (!enabled || !scopeIds) return;
    watchers.current = scopeIds
      .split(',')
      .map((id) => ({ scope: revScope.board(Number(id)), targets: [] }));
    const cleanups = watchers.current.map((watcher) => subscribe(watcher));
    return () => {
      cleanups.forEach((cleanup) => cleanup());
      watchers.current = [];
    };
  }, [enabled, scopeIds, subscribe]);
  useEffect(() => {
    for (const watcher of watchers.current) watcher.targets = targets;
  });
}
