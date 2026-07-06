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
  TextInput,
  Title,
} from "@mantine/core";
import { IconBulb } from "@tabler/icons-react";
import {
  useCreateGapMutation,
  useDecideGapMutation,
  useGapsQuery,
} from "@/features/kb-gaps/queries/kb-gap-query";
import { IKnowledgeGap } from "@/features/kb-gaps/services/kb-gap-service";
import { getAppName } from "@/lib/config.ts";

export default function GapsPage() {
  const { data, isLoading } = useGapsQuery("open");
  const create = useCreateGapMutation();
  const [question, setQuestion] = useState("");

  const gaps = data?.gaps ?? [];

  const add = () => {
    const q = question.trim();
    if (!q) return;
    create.mutate({ question: q }, { onSuccess: () => setQuestion("") });
  };

  return (
    <>
      <Helmet>
        <title>Knowledge Gaps - {getAppName()}</title>
      </Helmet>
      <Container size={820} py="lg">
        <Group gap="xs" mb="xs">
          <IconBulb size={24} />
          <Title order={2}>Knowledge Gaps</Title>
        </Group>
        <Text c="dimmed" mb="lg">
          Questions the knowledge base couldn't answer — captured automatically
          from Ask KB and added by hand. This is your backlog of what to write
          next.
        </Text>

        <Group align="end" mb="xl">
          <TextInput
            label="Add a gap"
            placeholder="A question the KB should be able to answer"
            value={question}
            onChange={(e) => setQuestion(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            style={{ flex: 1 }}
          />
          <Button onClick={add} loading={create.isPending}>
            Add
          </Button>
        </Group>

        {isLoading && <Text c="dimmed">Loading…</Text>}
        {!isLoading && gaps.length === 0 && (
          <Text c="dimmed">No open gaps. The KB is keeping up. 🎉</Text>
        )}

        <Stack gap="sm">
          {gaps.map((g) => (
            <GapCard key={g.id} gap={g} />
          ))}
        </Stack>
      </Container>
    </>
  );
}

function GapCard({ gap }: { gap: IKnowledgeGap }) {
  const decide = useDecideGapMutation();
  return (
    <Card withBorder radius="md" padding="md">
      <Group justify="space-between" mb={6}>
        <Text fw={500}>{gap.question}</Text>
        <Badge variant="light" color={gap.source === "qa_miss" ? "orange" : "gray"}>
          {gap.source === "qa_miss" ? "from Ask KB" : "manual"}
        </Badge>
      </Group>
      <Group gap="xs" mt="xs">
        <Anchor component={Link} to="/knowledge-agent" size="sm">
          Write this →
        </Anchor>
        <Button
          size="xs"
          variant="light"
          onClick={() =>
            decide.mutate({ gapId: gap.id, status: "resolved" })
          }
          disabled={decide.isPending}
        >
          Mark resolved
        </Button>
        <Button
          size="xs"
          variant="subtle"
          color="gray"
          onClick={() =>
            decide.mutate({ gapId: gap.id, status: "dismissed" })
          }
          disabled={decide.isPending}
        >
          Dismiss
        </Button>
      </Group>
    </Card>
  );
}
