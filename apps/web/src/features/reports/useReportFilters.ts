'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { monthDateRange } from './utils/reportDates';

export function useReportFilters(reset: () => void) {
  const searchParams = useSearchParams();
  const [defaults, setDefaults] = useState({ from: '', to: '' });
  useEffect(() => setDefaults(monthDateRange(new Date())), []);
  const update = (key: string, value: string) => {
    reset();
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    window.history.replaceState(null, '', `?${params}`);
  };
  return {
    from: searchParams.get('from') ?? defaults.from,
    to: searchParams.get('to') ?? defaults.to,
    userId: searchParams.get('userId') ?? '',
    setFrom: (value: string) => update('from', value),
    setTo: (value: string) => update('to', value),
    setUserId: (value: string) => update('userId', value),
  };
}
