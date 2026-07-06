import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  FileButton,
  Group,
  Paper,
  Pill,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { IconUpload } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { useGetSpacesQuery } from "@/features/space/queries/space-query";
import { useSubmitIntakeMutation } from "../queries/knowledge-agent-query";

const ACCEPT = ".txt,.md,.markdown,.html,.htm,.docx,.pdf";

export function StepIntake() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: spacesData } = useGetSpacesQuery({ limit: 100 });
  const submit = useSubmitIntakeMutation();

  const [spaceId, setSpaceId] = useState<string | null>(
    searchParams.get("spaceId"),
  );
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  const spaceOptions =
    spacesData?.items?.map((s) => ({ value: s.id, label: s.name })) ?? [];

  const onSubmit = async () => {
    if (!spaceId) {
      notifications.show({ color: "red", message: "Select a target space" });
      return;
    }
    if (text.trim().length === 0 && files.length === 0) {
      notifications.show({
        color: "red",
        message: "Paste some text or upload at least one file",
      });
      return;
    }

    const formData = new FormData();
    formData.append("spaceId", spaceId);
    if (title.trim()) formData.append("title", title.trim());
    if (text.trim()) formData.append("text", text);
    files.forEach((f) => formData.append("files", f, f.name));

    try {
      const { session } = await submit.mutateAsync(formData);
      navigate(`/knowledge-agent/${session.id}`);
    } catch (err: any) {
      notifications.show({
        color: "red",
        message:
          err?.response?.data?.message ?? "Failed to start the knowledge agent",
      });
    }
  };

  return (
    <Paper p="lg" withBorder radius="md">
      <Title order={3} mb="md">
        New knowledge intake
      </Title>
      <Stack>
        <Select
          label="Target space"
          description="Where this knowledge should land. The agent may suggest a better space."
          placeholder="Choose a space"
          data={spaceOptions}
          value={spaceId}
          onChange={setSpaceId}
          searchable
        />
        <TextInput
          label="Title (optional)"
          placeholder="A short label for this intake"
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
        />
        <Textarea
          label="Raw input"
          description="Paste unstructured notes, meeting minutes, etc."
          placeholder="Paste content here…"
          autosize
          minRows={6}
          maxRows={18}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
        />

        <div>
          <Group gap="xs" align="center">
            <FileButton
              onChange={(picked) =>
                setFiles((prev) => [...prev, ...(picked ?? [])])
              }
              accept={ACCEPT}
              multiple
            >
              {(props) => (
                <Button
                  {...props}
                  variant="light"
                  leftSection={<IconUpload size={16} />}
                >
                  Upload files
                </Button>
              )}
            </FileButton>
            <Text size="xs" c="dimmed">
              txt, md, html, docx, pdf
            </Text>
          </Group>
          {files.length > 0 && (
            <Group gap="xs" mt="xs">
              {files.map((f, i) => (
                <Pill
                  key={`${f.name}-${i}`}
                  withRemoveButton
                  onRemove={() =>
                    setFiles((prev) => prev.filter((_, idx) => idx !== i))
                  }
                >
                  {f.name}
                </Pill>
              ))}
            </Group>
          )}
        </div>

        <Group justify="flex-end">
          <Button onClick={onSubmit} loading={submit.isPending}>
            Analyze
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}
