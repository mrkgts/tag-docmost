import { useMutation, useQuery } from "@tanstack/react-query";
import { askKb, getKbQaStatus } from "../services/kb-qa-service";

export function useAskKbMutation() {
  return useMutation({ mutationFn: askKb });
}

export function useKbQaStatusQuery() {
  return useQuery({
    queryKey: ["kb-qa-status"],
    queryFn: getKbQaStatus,
  });
}
