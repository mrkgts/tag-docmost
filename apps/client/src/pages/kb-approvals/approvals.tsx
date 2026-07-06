import { useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  Anchor,
  Badge,
  Button,
  Card,
  Container,
  Group,
  Stack,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { IconChecks } from "@tabler/icons-react";
import {
  useApprovalsQuery,
  useReviewSessionMutation,
} from "@/features/knowledge-agent/queries/approvals-query";
import { IKnowledgeAgentSession } from "@/features/knowledge-agent/types/knowledge-agent.types";
import { getAppName } from "@/lib/config.ts";

export default function ApprovalsPage() {
  const { data, isLoading } = useApprovalsQuery();
  const sessions = data?.sessions ?? [];

  return (
    <>
      <Helmet>
        <title>Approvals - {getAppName()}</title>
      </Helmet>
      <Container size={820} py="lg">
        <Group gap="xs" mb="xs">
          <IconChecks size={24} />
          <Title order={2}>Approvals</Title>
        </Group>
        <Text c="dimmed" mb="lg">
          Change-sets submitted by others that you can approve before they are
          applied to the knowledge base. You cannot approve your own.
        </Text>

        {isLoading && <Text c="dimmed">Loading…</Text>}
        {!isLoading && sessions.length === 0 && (
          <Text c="dimmed">Nothing awaiting your approval right now.</Text>
        )}

        <Stack gap="md">
          {sessions.map((s) => (
            <ApprovalCard key={s.id} session={s} />
          ))}
        </Stack>
      </Container>
    </>
  );
}

function ApprovalCard({ session }: { session: IKnowledgeAgentSession }) {
  const [note, setNote] = useState("");
  const review = useReviewSessionMutation();

  const act = (decision: "approved" | "rejected") =>
    review.mutate({ sessionId: session.id, decision, note: note || undefined });

  return (
    <Card withBorder radius="md" padding="md">
      <Group justify="space-between" mb={6}>
        <Anchor component={Link} to={`/knowledge-agent/${session.id}`} fw={600}>
          {session.title || `Session ${session.id.slice(0, 8)}`}
        </Anchor>
        <Badge variant="light" color="yellow">
          pending
        </Badge>
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        Submitted{" "}
        {session.submittedAt
          ? new Date(session.submittedAt).toLocaleString()
          : "recently"}
        . Review the proposed changes, then approve or reject.
      </Text>
      <Textarea
        placeholder="Optional note to the author (required-ish for rejections)"
        autosize
        minRows={1}
        value={note}
        onChange={(e) => setNote(e.currentTarget.value)}
        mb="sm"
      />
      <Group gap="xs">
        <Button
          size="xs"
          color="green"
          loading={review.isPending}
          onClick={() => act("approved")}
        >
          Approve
        </Button>
        <Button
          size="xs"
          color="red"
          variant="light"
          loading={review.isPending}
          onClick={() => act("rejected")}
        >
          Reject
        </Button>
      </Group>
    </Card>
  );
}
