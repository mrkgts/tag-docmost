import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  Anchor,
  Badge,
  Container,
  Group,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { StepIntake } from "@/features/knowledge-agent/components/step-intake";
import { KnowledgeAgentWizard } from "@/features/knowledge-agent/components/knowledge-agent-wizard";
import { KaErrorBoundary } from "@/features/knowledge-agent/components/ka-error-boundary";
import { useListSessionsQuery } from "@/features/knowledge-agent/queries/knowledge-agent-query";
import { getAppName } from "@/lib/config.ts";

function RecentSessions() {
  const { data } = useListSessionsQuery();
  const sessions = data?.sessions ?? [];
  if (sessions.length === 0) return null;

  return (
    <Stack gap="xs" mt="xl">
      <Title order={5}>Recent intakes</Title>
      {sessions.slice(0, 10).map((s) => (
        <Group key={s.id} justify="space-between">
          <Anchor component={Link} to={`/knowledge-agent/${s.id}`}>
            {s.title || `Intake ${s.id.slice(0, 8)}`}
          </Anchor>
          <Badge variant="light" color="gray">
            {s.status}
          </Badge>
        </Group>
      ))}
    </Stack>
  );
}

export default function KnowledgeAgentPage() {
  const { sessionId } = useParams();

  return (
    <>
      <Helmet>
        <title>Knowledge Agent - {getAppName()}</title>
      </Helmet>
      <Container size={820} py="lg">
        <Title order={2} mb="xs">
          Knowledge Agent
        </Title>
        <Text c="dimmed" mb="lg">
          Add raw input and let the steward agent propose well-structured,
          non-duplicative changes to the knowledge base. You stay in control of
          what is applied.
        </Text>

        <KaErrorBoundary>
          {sessionId ? (
            <KnowledgeAgentWizard sessionId={sessionId} />
          ) : (
            <>
              <StepIntake />
              <RecentSessions />
            </>
          )}
        </KaErrorBoundary>
      </Container>
    </>
  );
}
