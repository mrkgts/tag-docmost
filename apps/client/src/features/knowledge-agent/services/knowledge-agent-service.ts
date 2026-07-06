import api from "@/lib/api-client.ts";
import {
  IChangePreview,
  IKnowledgeAgentChange,
  IKnowledgeAgentSession,
} from "../types/knowledge-agent.types";

export async function submitIntake(formData: FormData): Promise<{
  session: IKnowledgeAgentSession;
}> {
  const req = await api.post("/knowledge-agent/intake", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return req.data;
}

export async function listSessions(): Promise<{
  sessions: IKnowledgeAgentSession[];
}> {
  const req = await api.post("/knowledge-agent/sessions", {});
  return req.data;
}

export async function getSessionInfo(sessionId: string): Promise<{
  session: IKnowledgeAgentSession;
  changes: IKnowledgeAgentChange[];
}> {
  const req = await api.post("/knowledge-agent/sessions/info", { sessionId });
  return req.data;
}

export async function deleteSession(sessionId: string): Promise<void> {
  await api.post("/knowledge-agent/sessions/delete", { sessionId });
}

export async function answerQuestions(payload: {
  sessionId: string;
  answers: { questionId: string; answer: string }[];
  confirmedSpaceId?: string;
}): Promise<{ session: IKnowledgeAgentSession }> {
  const req = await api.post("/knowledge-agent/answer", payload);
  return req.data;
}

export async function editChange(payload: {
  sessionId: string;
  changeId: string;
  title?: string;
  proposedContentMd?: string;
  targetParentPageId?: string;
}): Promise<{ change: IKnowledgeAgentChange }> {
  const req = await api.post("/knowledge-agent/changes/edit", payload);
  return req.data;
}

export async function decideChange(payload: {
  sessionId: string;
  changeId?: string;
  changeIds?: string[];
  decision: "accepted" | "declined" | "pending";
}): Promise<void> {
  await api.post("/knowledge-agent/changes/decide", payload);
}

export async function previewChange(payload: {
  sessionId: string;
  changeId: string;
}): Promise<IChangePreview> {
  const req = await api.post("/knowledge-agent/changes/preview", payload);
  return req.data;
}

export async function applySession(
  sessionId: string,
): Promise<{ session: IKnowledgeAgentSession }> {
  const req = await api.post("/knowledge-agent/apply", { sessionId });
  return req.data;
}

export async function submitForApproval(
  sessionId: string,
): Promise<{ session: IKnowledgeAgentSession }> {
  const req = await api.post("/knowledge-agent/submit-for-approval", {
    sessionId,
  });
  return req.data;
}

export async function listApprovals(): Promise<{
  sessions: IKnowledgeAgentSession[];
}> {
  const req = await api.post("/knowledge-agent/approvals", {});
  return req.data;
}

export async function reviewSession(payload: {
  sessionId: string;
  decision: "approved" | "rejected";
  note?: string;
}): Promise<{ session: IKnowledgeAgentSession }> {
  const req = await api.post("/knowledge-agent/review", payload);
  return req.data;
}
