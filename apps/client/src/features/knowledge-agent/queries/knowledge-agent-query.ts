import {
  useMutation,
  useQuery,
  useQueryClient,
  UseQueryResult,
} from "@tanstack/react-query";
import {
  answerQuestions,
  applySession,
  decideChange,
  deleteSession,
  editChange,
  getSessionInfo,
  listSessions,
  submitIntake,
} from "../services/knowledge-agent-service";
import {
  IKnowledgeAgentChange,
  IKnowledgeAgentSession,
  KnowledgeAgentStatus,
} from "../types/knowledge-agent.types";

const BUSY: KnowledgeAgentStatus[] = ["analyzing", "proposing", "applying"];

export function useSessionInfoQuery(
  sessionId?: string,
): UseQueryResult<
  { session: IKnowledgeAgentSession; changes: IKnowledgeAgentChange[] },
  Error
> {
  return useQuery({
    queryKey: ["knowledge-agent", "session", sessionId],
    queryFn: () => getSessionInfo(sessionId as string),
    enabled: !!sessionId,
    refetchInterval: (query) => {
      const status = query.state.data?.session?.status;
      return status && BUSY.includes(status) ? 2000 : false;
    },
  });
}

export function useListSessionsQuery() {
  return useQuery({
    queryKey: ["knowledge-agent", "sessions"],
    queryFn: () => listSessions(),
  });
}

export function useSubmitIntakeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (formData: FormData) => submitIntake(formData),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["knowledge-agent", "sessions"],
      });
    },
  });
}

function invalidateSession(queryClient: ReturnType<typeof useQueryClient>, sessionId: string) {
  queryClient.invalidateQueries({
    queryKey: ["knowledge-agent", "session", sessionId],
  });
}

export function useAnswerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: answerQuestions,
    onSuccess: (_data, variables) =>
      invalidateSession(queryClient, variables.sessionId),
  });
}

export function useEditChangeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: editChange,
    onSuccess: (_data, variables) =>
      invalidateSession(queryClient, variables.sessionId),
  });
}

export function useDecideChangeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: decideChange,
    onSuccess: (_data, variables) =>
      invalidateSession(queryClient, variables.sessionId),
  });
}

export function useApplyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => applySession(sessionId),
    onSuccess: (_data, sessionId) => invalidateSession(queryClient, sessionId),
  });
}

export function useDeleteSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => deleteSession(sessionId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["knowledge-agent", "sessions"],
      }),
  });
}
