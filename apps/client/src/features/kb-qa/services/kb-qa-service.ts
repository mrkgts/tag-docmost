import api from "@/lib/api-client.ts";
import { IAskResult } from "../types/kb-qa.types";

export async function askKb(payload: {
  question: string;
  chatId?: string;
}): Promise<IAskResult> {
  const req = await api.post("/kb-qa/ask", payload);
  return req.data;
}

export async function getKbQaStatus(): Promise<{ embeddedChunks: number }> {
  const req = await api.post("/kb-qa/status", {});
  return req.data;
}

export async function reindexKb(
  spaceId?: string,
): Promise<{ started: boolean }> {
  const req = await api.post("/kb-qa/reindex", { spaceId });
  return req.data;
}
