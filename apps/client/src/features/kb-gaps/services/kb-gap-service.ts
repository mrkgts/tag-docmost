import api from "@/lib/api-client.ts";

export interface IKnowledgeGap {
  id: string;
  spaceId: string | null;
  question: string;
  source: "qa_miss" | "manual";
  status: "open" | "triaged" | "resolved" | "dismissed";
  note: string | null;
  sessionId: string | null;
  createdAt: string;
}

export async function listGaps(
  status?: string,
): Promise<{ gaps: IKnowledgeGap[] }> {
  const req = await api.post("/kb-gaps/list", { status });
  return req.data;
}

export async function createGap(payload: {
  question: string;
  spaceId?: string;
}): Promise<{ gap: IKnowledgeGap }> {
  const req = await api.post("/kb-gaps/create", payload);
  return req.data;
}

export async function decideGap(payload: {
  gapId: string;
  status: "open" | "triaged" | "resolved" | "dismissed";
  note?: string;
  sessionId?: string;
}): Promise<void> {
  await api.post("/kb-gaps/decide", payload);
}
