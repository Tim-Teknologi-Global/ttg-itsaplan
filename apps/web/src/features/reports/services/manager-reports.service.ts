import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth-client';
import { downloadBlob } from '@/utils/chartExport';
import {
  developmentReport,
  downloadManagerReport,
  getWeeklySettings,
  putWeeklySettings,
  saveWeeklyBaseline,
  managerReportProjects,
  saveReportMultipliers,
  weeklyReport,
  type DevelopmentInput,
  type Multiplier,
  type WeeklyInput,
  type WeeklySettings,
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
export function useWeeklySettings(teamId: number) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: ['reports', 'manager', session?.user.id, teamId, 'weekly-settings'],
    queryFn: () => getWeeklySettings(teamId),
    enabled: !!session,
  });
}
export function useSaveWeeklySettings(teamId: number) {
  const client = useQueryClient();
  const { data: session } = useSession();
  const key = ['reports', 'manager', session?.user.id, teamId];
  return useMutation({
    mutationFn: (settings: WeeklySettings) => putWeeklySettings(teamId, settings),
    onSuccess: (data) => {
      client.setQueryData([...key, 'weekly-settings'], data);
      void client.invalidateQueries({ queryKey: [...key, 'weekly'] });
    },
  });
}
export function useSaveWeeklyBaseline(teamId: number) {
  const client = useQueryClient();
  const { data: session } = useSession();
  return useMutation({
    mutationFn: (from: string) => saveWeeklyBaseline(teamId, from),
    onSuccess: () =>
      void client.invalidateQueries({
        queryKey: ['reports', 'manager', session?.user.id, teamId, 'weekly'],
      }),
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
