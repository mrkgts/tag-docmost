import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createGap, decideGap, listGaps } from "../services/kb-gap-service";

export function useGapsQuery(status?: string) {
  return useQuery({
    queryKey: ["kb-gaps", status ?? "all"],
    queryFn: () => listGaps(status),
  });
}

export function useCreateGapMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGap,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["kb-gaps"] }),
  });
}

export function useDecideGapMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: decideGap,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["kb-gaps"] }),
  });
}
