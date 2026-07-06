import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listApprovals,
  reviewSession,
  submitForApproval,
} from "../services/knowledge-agent-service";

export function useApprovalsQuery() {
  return useQuery({
    queryKey: ["ka-approvals"],
    queryFn: listApprovals,
  });
}

export function useReviewSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: reviewSession,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["ka-approvals"] }),
  });
}

export function useSubmitForApprovalMutation() {
  return useMutation({ mutationFn: submitForApproval });
}
