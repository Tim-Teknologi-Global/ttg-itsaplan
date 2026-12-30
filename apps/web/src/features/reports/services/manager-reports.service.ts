import { useMutation, useQuery } from '@tanstack/react-query';
import { useSession } from '@/lib/auth-client';
import { downloadBlob } from '@/utils/chartExport';
import {
  developmentReport,
  downloadManagerReport,
  managerReportProjects,
  saveReportMultipliers,
  weeklyReport,
  type DevelopmentInput,
  type Multiplier,
  type WeeklyInput,
} from '@/lib/api/endpoints/manager-reports';

export function useManagerProjects(teamId: number) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: ['reports', 'manager', session?.user.id, teamId, 'projects'],
    queryFn: () => managerReportProjects(teamId),
    enabled: !!session,
  });
}
export function useWeeklyReport(teamId: number, input: WeeklyInput, enabled: boolean) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: ['reports', 'manager', session?.user.id, teamId, 'weekly', input],
    queryFn: () => weeklyReport(teamId, input),
    enabled: enabled && !!session,
  });
}
export function useDevelopmentReport(teamId: number, input: DevelopmentInput, enabled: boolean) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: ['reports', 'manager', session?.user.id, teamId, 'development', input],
    queryFn: () => developmentReport(teamId, input),
    enabled: enabled && !!session,
  });
}
export function useSaveReportMultipliers(teamId: number, projectId: number) {
  return useMutation({
    mutationFn: (values: Multiplier[]) => saveReportMultipliers(teamId, projectId, values),
  });
}
export function useManagerReportDownload(teamId: number, type: 'weekly' | 'development') {
  return useMutation({
    mutationFn: async (input: WeeklyInput | DevelopmentInput) => {
      const blob = await downloadManagerReport(teamId, type, input);
      downloadBlob(
        blob,
        `${type === 'weekly' ? 'weekly-pm-report' : 'development-report'}-${input.from}.${type === 'weekly' ? 'docx' : 'xlsx'}`,
      );
    },
  });
}
