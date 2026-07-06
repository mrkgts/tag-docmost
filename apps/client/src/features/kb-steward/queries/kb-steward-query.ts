import { useMutation, useQuery } from "@tanstack/react-query";
import {
  decideFinding,
  getAuditRun,
  runAudit,
} from "../services/kb-steward-service";

export function useRunAuditMutation() {
  return useMutation({ mutationFn: runAudit });
}

export function useAuditRunQuery(runId: string | null) {
  return useQuery({
    queryKey: ["kb-audit-run", runId],
    queryFn: () => getAuditRun(runId as string),
    enabled: !!runId,
    // Poll while the audit is still running.
    refetchInterval: (query) =>
      query.state.data?.run?.status === "running" ? 2000 : false,
  });
}

export function useDecideFindingMutation() {
  return useMutation({ mutationFn: decideFinding });
}
