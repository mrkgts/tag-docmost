import api from "@/lib/api-client.ts";

export interface IAuditFinding {
  id: string;
  runId: string;
  spaceId: string;
  pageId: string | null;
  pageSlugId: string | null;
  kind: string;
  severity: string;
  detail: string;
  suggestedAction: string | null;
  status: string;
}

export interface IAuditRun {
  id: string;
  spaceId: string;
  status: string;
  summary: string | null;
  findingsCount: number;
  error: string | null;
  createdAt: string;
}

export async function runAudit(spaceId: string): Promise<{ run: IAuditRun }> {
  const req = await api.post("/kb-steward/run", { spaceId });
  return req.data;
}

export async function listAuditRuns(
  spaceId?: string,
): Promise<{ runs: IAuditRun[] }> {
  const req = await api.post("/kb-steward/runs", { spaceId });
  return req.data;
}

export async function getAuditRun(
  runId: string,
): Promise<{ run: IAuditRun; findings: IAuditFinding[] }> {
  const req = await api.post("/kb-steward/runs/info", { runId });
  return req.data;
}

export async function decideFinding(payload: {
  findingId: string;
  status: "dismissed" | "resolved" | "open";
}): Promise<void> {
  await api.post("/kb-steward/findings/decide", payload);
}
