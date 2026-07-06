import { useQuery } from "@tanstack/react-query";
import { Loader, Text } from "@mantine/core";
import { previewChange } from "../services/knowledge-agent-service";
import { HistoryEditor } from "@/features/page-history/components/history-editor";

interface Props {
  sessionId: string;
  changeId: string;
}

// Reuses the page-history word-level diff renderer. For create_page there is no
// previousContent (renders the proposed content plainly); for remove_page the
// proposed doc is empty so the current content renders as deleted.
export function ChangeDiffPreview({ sessionId, changeId }: Props) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["knowledge-agent", "preview", sessionId, changeId],
    queryFn: () => previewChange({ sessionId, changeId }),
  });

  if (isPending) return <Loader size="sm" />;
  if (isError || !data)
    return (
      <Text size="sm" c="red">
        Failed to render preview.
      </Text>
    );

  return (
    <HistoryEditor
      title={data.title ?? "Untitled"}
      content={data.contentJson}
      previousContent={data.previousContentJson ?? undefined}
    />
  );
}
