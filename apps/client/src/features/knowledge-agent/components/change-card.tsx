import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Collapse,
  Group,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import {
  IconCheck,
  IconX,
  IconPencil,
  IconChevronDown,
} from "@tabler/icons-react";
import { IKnowledgeAgentChange } from "../types/knowledge-agent.types";
import {
  useDecideChangeMutation,
  useEditChangeMutation,
} from "../queries/knowledge-agent-query";
import { ChangeDiffPreview } from "./change-diff-preview";

const TYPE_LABEL: Record<string, string> = {
  create_page: "New page",
  update_page: "Update page",
  remove_page: "Remove page",
};

const TYPE_COLOR: Record<string, string> = {
  create_page: "green",
  update_page: "blue",
  remove_page: "red",
};

interface Props {
  sessionId: string;
  change: IKnowledgeAgentChange;
}

export function ChangeCard({ sessionId, change }: Props) {
  const [showDiff, setShowDiff] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(change.title ?? "");
  const [content, setContent] = useState(change.proposedContentMd ?? "");

  const decide = useDecideChangeMutation();
  const edit = useEditChangeMutation();

  const isRemove = change.changeType === "remove_page";

  const onSaveEdit = async () => {
    await edit.mutateAsync({
      sessionId,
      changeId: change.id,
      title,
      proposedContentMd: content,
    });
    setEditing(false);
  };

  return (
    <Card withBorder radius="md" padding="md">
      <Group justify="space-between" mb="xs" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <Badge color={TYPE_COLOR[change.changeType]} variant="light">
            {TYPE_LABEL[change.changeType]}
          </Badge>
          {change.confidence && (
            <Badge color="gray" variant="outline">
              {change.confidence} confidence
            </Badge>
          )}
          {change.wasEdited && (
            <Badge color="grape" variant="light">
              edited
            </Badge>
          )}
          <Text fw={600} lineClamp={1}>
            {change.title ?? "(untitled)"}
          </Text>
        </Group>
        <Badge
          color={
            change.decision === "accepted"
              ? "green"
              : change.decision === "declined"
                ? "red"
                : "gray"
          }
        >
          {change.decision}
        </Badge>
      </Group>

      {change.rationale && (
        <Text size="sm" c="dimmed" mb="xs">
          {change.rationale}
        </Text>
      )}

      {change.applyStatus && (
        <Text
          size="sm"
          c={change.applyStatus === "applied" ? "green" : "red"}
          mb="xs"
        >
          {change.applyStatus === "applied"
            ? "Applied"
            : `Failed: ${change.applyError ?? "unknown error"}`}
        </Text>
      )}

      <Group gap="xs" mb={showDiff ? "sm" : 0}>
        <Button
          size="xs"
          variant="subtle"
          leftSection={<IconChevronDown size={14} />}
          onClick={() => setShowDiff((s) => !s)}
        >
          {showDiff ? "Hide" : "Preview changes"}
        </Button>
        {!isRemove && (
          <Button
            size="xs"
            variant="subtle"
            leftSection={<IconPencil size={14} />}
            onClick={() => setEditing((e) => !e)}
          >
            {editing ? "Cancel edit" : "Edit"}
          </Button>
        )}
        <Button
          size="xs"
          color="green"
          variant={change.decision === "accepted" ? "filled" : "light"}
          leftSection={<IconCheck size={14} />}
          onClick={() =>
            decide.mutate({
              sessionId,
              changeId: change.id,
              decision: "accepted",
            })
          }
        >
          Accept
        </Button>
        <Button
          size="xs"
          color="red"
          variant={change.decision === "declined" ? "filled" : "light"}
          leftSection={<IconX size={14} />}
          onClick={() =>
            decide.mutate({
              sessionId,
              changeId: change.id,
              decision: "declined",
            })
          }
        >
          Decline
        </Button>
      </Group>

      {editing && !isRemove && (
        <Stack gap="xs" mt="sm">
          <TextInput
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <Textarea
            label="Proposed content (Markdown)"
            autosize
            minRows={6}
            maxRows={20}
            value={content}
            onChange={(e) => setContent(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button size="xs" onClick={onSaveEdit} loading={edit.isPending}>
              Save edit
            </Button>
          </Group>
        </Stack>
      )}

      <Collapse in={showDiff}>
        <div style={{ marginTop: 12 }}>
          {showDiff && (
            <ChangeDiffPreview sessionId={sessionId} changeId={change.id} />
          )}
        </div>
      </Collapse>
    </Card>
  );
}
