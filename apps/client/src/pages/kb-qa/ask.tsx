import { useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Container,
  Group,
  List,
  Loader,
  Stack,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { IconAlertCircle, IconSparkles } from "@tabler/icons-react";
import { useAskKbMutation } from "@/features/kb-qa/queries/kb-qa-query";
import { IAskResult } from "@/features/kb-qa/types/kb-qa.types";
import { buildPageUrl } from "@/features/page/page.utils";
import { getAppName } from "@/lib/config.ts";

export default function AskKbPage() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<IAskResult | null>(null);
  const ask = useAskKbMutation();

  const submit = () => {
    const q = question.trim();
    if (q.length === 0 || ask.isPending) return;
    ask.mutate(
      { question: q },
      { onSuccess: (data) => setResult(data) },
    );
  };

  return (
    <>
      <Helmet>
        <title>Ask TAG KB - {getAppName()}</title>
      </Helmet>
      <Container size={820} py="lg">
        <Group gap="xs" mb="xs">
          <IconSparkles size={24} />
          <Title order={2}>Ask TAG KB</Title>
        </Group>
        <Text c="dimmed" mb="lg">
          Ask a question in your own words. Answers are drawn only from knowledge
          base pages you have access to, with links to the sources.
        </Text>

        <Textarea
          placeholder="e.g. What is our standard engagement-debrief structure?"
          autosize
          minRows={2}
          maxRows={6}
          value={question}
          onChange={(e) => setQuestion(e.currentTarget.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") submit();
          }}
        />
        <Group justify="space-between" mt="sm">
          <Text size="xs" c="dimmed">
            Ctrl/⌘ + Enter to ask
          </Text>
          <Button
            onClick={submit}
            loading={ask.isPending}
            disabled={question.trim().length === 0}
          >
            Ask
          </Button>
        </Group>

        {ask.isError && (
          <Alert
            mt="md"
            color="red"
            icon={<IconAlertCircle size={18} />}
            title="Couldn't get an answer"
          >
            Something went wrong. The Q&A service may not be configured, or the
            knowledge base has not been indexed yet.
          </Alert>
        )}

        {ask.isPending && (
          <Group mt="xl" gap="xs">
            <Loader size="sm" />
            <Text c="dimmed">Searching the knowledge base…</Text>
          </Group>
        )}

        {result && !ask.isPending && (
          <Answer result={result} />
        )}
      </Container>
    </>
  );
}

function Answer({ result }: { result: IAskResult }) {
  return (
    <Stack mt="xl" gap="md">
      <Card withBorder radius="md" padding="lg">
        <Text style={{ whiteSpace: "pre-wrap" }}>{result.answer}</Text>
      </Card>

      {result.sources.length > 0 && (
        <Box>
          <Title order={5} mb="xs">
            Sources
          </Title>
          <List spacing="xs" size="sm">
            {result.sources.map((s) => (
              <List.Item key={s.ref}>
                <Anchor
                  component={Link}
                  to={buildPageUrl(
                    undefined as unknown as string,
                    s.slugId ?? s.pageId,
                    s.title ?? undefined,
                  )}
                >
                  [{s.ref}] {s.title || "Untitled page"}
                </Anchor>
              </List.Item>
            ))}
          </List>
        </Box>
      )}
    </Stack>
  );
}
