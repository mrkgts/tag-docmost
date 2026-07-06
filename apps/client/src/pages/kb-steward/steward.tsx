import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Container,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconSparkles } from "@tabler/icons-react";
import { useGetSpacesQuery } from "@/features/space/queries/space-query";
import {
  useAuditRunQuery,
  useDecideFindingMutation,
  useRunAuditMutation,
} from "@/features/kb-steward/queries/kb-steward-query";
import { IAuditFinding } from "@/features/kb-steward/services/kb-steward-service";
import { getAppName } from "@/lib/config.ts";

const severityColor: Record<string, string> = {
  high: "red",
  medium: "yellow",
  low: "gray",
};

export default function StewardPage() {
  const { data: spacesData } = useGetSpacesQuery({ limit: 100 });
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const runAudit = useRunAuditMutation();
  const { data: runData } = useAuditRunQuery(runId);
  const decide = useDecideFindingMutation();

  const decideFinding = (
    findingId: string,
    status: "dismissed" | "resolved",
  ) =>
    decide.mutate(
      { findingId, status },
      {
        onSuccess: () =>
          queryClient.invalidateQueries({
            queryKey: ["kb-audit-run", runId],
          }),
      },
    );

  const spaceOptions = useMemo(
    () =>
      spacesData?.items?.map((s) => ({ value: s.id, label: s.name })) ?? [],
    [spacesData],
  );

  const start = () => {
    if (!spaceId) return;
    runAudit.mutate(spaceId, { onSuccess: (d) => setRunId(d.run.id) });
  };

  const run = runData?.run;
  const findings = runData?.findings ?? [];
  const openFindings = findings.filter((f) => f.status === "open");

  return (
    <>
      <Helmet>
        <title>Steward Rounds - {getAppName()}</title>
      </Helmet>
      <Container size={860} py="lg">
        <Group gap="xs" mb="xs">
          <IconSparkles size={24} />
          <Title order={2}>Steward Rounds</Title>
        </Group>
        <Text c="dimmed" mb="lg">
          Let the steward agent review a space and flag health issues —
          duplicates, contradictions, stale pages, missing metadata,
          confidentiality mismatches. You decide what to act on.
        </Text>

        <Group align="end">
          <Select
            label="Space to audit"
            placeholder="Choose a space"
            data={spaceOptions}
            value={spaceId}
            onChange={setSpaceId}
            searchable
            w={360}
          />
          <Button
            onClick={start}
            loading={runAudit.isPending}
            disabled={!spaceId}
          >
            Run audit
          </Button>
        </Group>

        {run?.status === "running" && (
          <Group mt="xl" gap="xs">
            <Loader size="sm" />
            <Text c="dimmed">The steward is reviewing the space…</Text>
          </Group>
        )}

        {run?.status === "failed" && (
          <Alert mt="xl" color="red" title="Audit failed">
            {run.error ?? "Something went wrong."}
          </Alert>
        )}

        {run?.status === "completed" && (
          <Stack mt="xl" gap="md">
            {run.summary && (
              <Card withBorder radius="md" padding="md">
                <Text fw={600} mb={4}>
                  Summary
                </Text>
                <Text size="sm">{run.summary}</Text>
              </Card>
            )}

            <Group justify="space-between">
              <Title order={4}>
                {openFindings.length} open finding
                {openFindings.length === 1 ? "" : "s"}
              </Title>
            </Group>

            {openFindings.length === 0 && (
              <Text c="dimmed">
                No open findings — this space looks healthy. 🎉
              </Text>
            )}

            {openFindings.map((f) => (
              <FindingCard
                key={f.id}
                finding={f}
                busy={decide.isPending}
                onDismiss={() => decideFinding(f.id, "dismissed")}
                onResolve={() => decideFinding(f.id, "resolved")}
              />
            ))}
          </Stack>
        )}
      </Container>
    </>
  );
}

function FindingCard({
  finding,
  busy,
  onDismiss,
  onResolve,
}: {
  finding: IAuditFinding;
  busy: boolean;
  onDismiss: () => void;
  onResolve: () => void;
}) {
  return (
    <Card withBorder radius="md" padding="md">
      <Group justify="space-between" mb={6}>
        <Group gap="xs">
          <Badge color={severityColor[finding.severity] ?? "gray"}>
            {finding.severity}
          </Badge>
          <Badge variant="light">{finding.kind.replace("_", " ")}</Badge>
        </Group>
      </Group>
      <Text size="sm" mb={4}>
        {finding.detail}
      </Text>
      {finding.suggestedAction && (
        <Text size="sm" c="dimmed" mb={6}>
          <b>Suggested:</b> {finding.suggestedAction}
        </Text>
      )}
      <Group gap="xs" mt="xs">
        {finding.pageSlugId && (
          <Anchor
            component={Link}
            to={`/knowledge-agent?spaceId=${finding.spaceId}`}
            size="sm"
          >
            Fix with agent
          </Anchor>
        )}
        <Button size="xs" variant="light" onClick={onResolve} disabled={busy}>
          Mark resolved
        </Button>
        <Button
          size="xs"
          variant="subtle"
          color="gray"
          onClick={onDismiss}
          disabled={busy}
        >
          Dismiss
        </Button>
      </Group>
    </Card>
  );
}
