'use client';

import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function ReportsFilters({
  from,
  to,
  userId,
  setFrom,
  setTo,
  setUserId,
  authors,
}: {
  from: string;
  to: string;
  userId: string;
  setFrom: (value: string) => void;
  setTo: (value: string) => void;
  setUserId: (value: string) => void;
  authors?: { userId: string; userName: string }[];
}) {
  const t = useTranslations('reports');
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">
        {t('from')}
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label className="grid gap-1 text-sm">
        {t('to')}
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
      {authors && (
        <label className="grid gap-1 text-sm">
          {t('author')}
          <Select
            value={userId || 'all'}
            onValueChange={(value) => setUserId(value === 'all' ? '' : value)}
          >
            <SelectTrigger className="min-w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('everyone')}</SelectItem>
              {authors.map((author) => (
                <SelectItem key={author.userId} value={author.userId}>
                  {author.userName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      )}
    </div>
  );
}
