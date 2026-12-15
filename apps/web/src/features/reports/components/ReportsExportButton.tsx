'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadTimesheet } from '@/lib/api/endpoints/reports';

export default function ReportsExportButton({
  workspaceId,
  from,
  to,
  userId,
  disabled,
}: {
  workspaceId: number;
  from: string;
  to: string;
  userId?: string;
  disabled: boolean;
}) {
  const t = useTranslations('reports');
  const [pending, setPending] = useState(false);
  const lock = useRef(false);

  async function download() {
    if (lock.current || disabled) return;
    lock.current = true;
    setPending(true);
    try {
      const blob = await downloadTimesheet(workspaceId, { from, to, userId });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `timesheet-${from}-${to}.xlsx`;
      anchor.hidden = true;
      try {
        document.body.append(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      toast.success(t('exportSuccess'));
    } catch {
      toast.error(t('exportFailed'));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <Button variant="outline" disabled={disabled || pending} onClick={() => void download()}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
      {pending ? t('exporting') : t('export')}
    </Button>
  );
}
