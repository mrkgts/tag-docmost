import { useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  List,
  Loader,
  Paper,
  Radio,
  Stack,
  Stepper,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconInfoCircle,
  IconSparkles,
} from "@tabler/icons-react";
import { useGetSpacesQuery } from "@/features/space/queries/space-query";
import {
  useAnswerMutation,
  useApplyMutation,
  useDecideChangeMutation,
  useSessionInfoQuery,
} from "../queries/knowledge-agent-query";
import { useSubmitForApprovalMutation } from "../queries/approvals-query";
import { ChangeCard } from "./change-card";
import { IKnowledgeAgentChange } from "../types/knowledge-agent.types";

const STATUS_TO_STEP: Record<string, number> = {
  intake: 0,
  analyzing: 1,
  awaiting_questions: 1,
  proposing: 2,
  awaiting_review: 2,
  applying: 3,
  applied: 3,
  failed: 1,
};

const FINDING_COLOR: Record<string, string> = {
  duplicate: "orange",
  contradiction: "red",
  outdated: "yellow",
  gap: "blue",
  note: "gray",
};

export function KnowledgeAgentWizard({ sessionId }: { sessionId: string }) {
  const { data, isPending, refetch } = useSessionInfoQuery(sessionId);
  const { data: spacesData } = useGetSpacesQuery({ limit: 100 });
  const answer = useAnswerMutation();
  const apply = useApplyMutation();
  const decide = useDecideChangeMutation();
  const submitForApproval = useSubmitForApprovalMutation();

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [switchSpace, setSwitchSpace] = useState<"keep" | "switch">("keep");

  const session = data?.session;
  const changes = data?.changes ?? [];

  const suggestedSpaceId = useMemo(() => {
    const slug = session?.report?.spaceFit?.suggestedSpaceSlug;
    if (!slug) return undefined;
    return spacesData?.items?.find((s) => s.slug === slug)?.id;
  }, [session, spacesData]);

  if (isPending || !session) {
    return <Loader />;
  }

  const step = STATUS_TO_STEP[session.status] ?? 0;
  const busy = ["analyzing", "proposing", "applying"].includes(session.status);

  const onSubmitAnswers = async () => {
    const payloadAnswers = (session.questions ?? []).map((q) => ({
      questionId: q.id,
      answer: answers[q.id] ?? "",
    }));
    await answer.mutateAsync({
      sessionId,
      answers: payloadAnswers,
      confirmedSpaceId:
        switchSpace === "switch" ? suggestedSpaceId : undefined,
    });
  };

  const acceptedCount = changes.filter((c) => c.decision === "accepted").length;

  const acceptAll = () => {
    decide.mutate({
      sessionId,
      changeIds: changes.map((c) => c.id),
      decision: "accepted",
    });
  };

  return (
    <Stack>
      <Stepper active={step} size="sm">
        <Stepper.Step label="Intake" />
        <Stepper.Step label="Analysis" />
        <Stepper.Step label="Review" />
        <Stepper.Step label="Apply" />
      </Stepper>

      {session.status === "failed" && (
        <Alert
          color="red"
          icon={<IconAlertTriangle size={16} />}
          title="The agent failed"
        >
          {session.error ?? "Unknown error"}
        </Alert>
      )}

      {busy && (
        <Paper p="lg" withBorder radius="md">
          <Group>
            <Loader size="sm" />
            <Text>
              {session.status === "analyzing" &&
                "Analyzing the input against the knowledge base…"}
              {session.status === "proposing" && "Drafting proposed changes…"}
              {session.status === "applying" && "Applying approved changes…"}
            </Text>
          </Group>
        </Paper>
      )}

      {session.status === "awaiting_questions" && session.report && (
        <AnalysisStep
          report={session.report}
          questions={session.questions ?? []}
          answers={answers}
          setAnswers={setAnswers}
          suggestedSpaceId={suggestedSpaceId}
          switchSpace={switchSpace}
          setSwitchSpace={setSwitchSpace}
          onSubmit={onSubmitAnswers}
          submitting={answer.isPending}
          findingColor={FINDING_COLOR}
        />
      )}

      {session.status === "awaiting_review" && (
        <Stack>
          <Group justify="space-between">
            <Title order={4}>
              Proposed changes{" "}
              <Badge variant="light">{changes.length}</Badge>
            </Title>
            <Group>
              <Button variant="default" size="xs" onClick={acceptAll}>
                Accept all
              </Button>
              {session.approvalStatus === "pending" ? (
                <Badge color="yellow" size="lg" variant="light">
                  Awaiting approval
                </Badge>
              ) : session.approvalStatus === "not_required" ||
                session.approvalStatus === "rejected" ? (
                <Button
                  variant="light"
                  disabled={acceptedCount === 0}
                  loading={submitForApproval.isPending}
                  onClick={() =>
                    submitForApproval.mutate(sessionId, {
                      onSuccess: () => refetch(),
                    })
                  }
                >
                  {session.approvalStatus === "rejected"
                    ? "Resubmit for approval"
                    : "Submit for approval"}
                </Button>
              ) : null}
              <Button
                leftSection={<IconSparkles size={16} />}
                disabled={
                  acceptedCount === 0 ||
                  session.approvalStatus === "pending" ||
                  session.approvalStatus === "rejected"
                }
                loading={apply.isPending}
                onClick={() => apply.mutate(sessionId)}
              >
                Apply {acceptedCount} accepted
              </Button>
            </Group>
          </Group>
          {session.approvalStatus === "approved" && (
            <Alert color="green" variant="light">
              Approved — you can apply these changes.
            </Alert>
          )}
          {session.approvalStatus === "rejected" && (
            <Alert color="red" variant="light" title="Changes rejected">
              {session.reviewNote || "Address the feedback and resubmit."}
            </Alert>
          )}
          {changes.length === 0 && (
            <Text c="dimmed">
              The agent proposed no changes for this input.
            </Text>
          )}
          {changes.map((c) => (
            <ChangeCard key={c.id} sessionId={sessionId} change={c} />
          ))}
        </Stack>
      )}

      {session.status === "applied" && (
        <ApplyResult changes={changes} />
      )}
    </Stack>
  );
}

function AnalysisStep(props: {
  report: NonNullable<
    ReturnType<typeof useSessionInfoQuery>["data"]
  >["session"]["report"];
  questions: { id: string; question: string }[];
  answers: Record<string, string>;
  setAnswers: (fn: (prev: Record<string, string>) => Record<string, string>) => void;
  suggestedSpaceId?: string;
  switchSpace: "keep" | "switch";
  setSwitchSpace: (v: "keep" | "switch") => void;
  onSubmit: () => void;
  submitting: boolean;
  findingColor: Record<string, string>;
}) {
  const { report } = props;
  if (!report) return null;

  return (
    <Stack>
      <Paper p="lg" withBorder radius="md">
        <Title order={4} mb="xs">
          Analysis
        </Title>
        <Text mb="md">{report.summary}</Text>

        {report.findings.length > 0 && (
          <List spacing="xs" mb="md">
            {report.findings.map((f, i) => (
              <List.Item
                key={i}
                icon={
                  <Badge color={props.findingColor[f.kind]} variant="light">
                    {f.kind}
                  </Badge>
                }
              >
                {f.detail}
              </List.Item>
            ))}
          </List>
        )}

        {!report.spaceFit.fits && (
          <Alert
            color="yellow"
            icon={<IconInfoCircle size={16} />}
            title="Space fit"
            mb="md"
          >
            <Text size="sm" mb="xs">
              {report.spaceFit.reason}
            </Text>
            {props.suggestedSpaceId && (
              <Radio.Group
                value={props.switchSpace}
                onChange={(v) =>
                  props.setSwitchSpace(v as "keep" | "switch")
                }
              >
                <Group>
                  <Radio value="keep" label="Keep my chosen space" />
                  <Radio
                    value="switch"
                    label="Use the agent's suggested space"
                  />
                </Group>
              </Radio.Group>
            )}
          </Alert>
        )}
      </Paper>

      <Paper p="lg" withBorder radius="md">
        <Title order={4} mb="xs">
          {props.questions.length > 0
            ? "A few questions"
            : "Ready to propose changes"}
        </Title>
        <Stack>
          {props.questions.map((q) => (
            <Textarea
              key={q.id}
              label={q.question}
              autosize
              minRows={2}
              value={props.answers[q.id] ?? ""}
              onChange={(e) => {
                // Capture synchronously: the state-updater runs after the
                // handler returns, by which point React has nulled currentTarget.
                const value = e.currentTarget.value;
                props.setAnswers((prev) => ({ ...prev, [q.id]: value }));
              }}
            />
          ))}
          <Group justify="flex-end">
            <Button onClick={props.onSubmit} loading={props.submitting}>
              Generate proposal
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Stack>
  );
}

function ApplyResult({ changes }: { changes: IKnowledgeAgentChange[] }) {
  const applied = changes.filter((c) => c.applyStatus === "applied");
  const failed = changes.filter((c) => c.applyStatus === "apply_failed");
  const skipped = changes.filter(
    (c) => c.decision !== "accepted" && !c.applyStatus,
  );

  return (
    <Stack>
      <Alert color="green" title="Changes applied">
        {applied.length} applied, {failed.length} failed, {skipped.length}{" "}
        declined/skipped.
      </Alert>
      {changes.map((c) => (
        <Card key={c.id} withBorder radius="md" padding="sm">
          <Group justify="space-between">
            <Text fw={500}>{c.title ?? "(untitled)"}</Text>
            <Badge
              color={
                c.applyStatus === "applied"
                  ? "green"
                  : c.applyStatus === "apply_failed"
                    ? "red"
                    : "gray"
              }
            >
              {c.applyStatus ?? c.decision}
            </Badge>
          </Group>
          {c.applyError && (
            <Text size="sm" c="red" mt={4}>
              {c.applyError}
            </Text>
          )}
        </Card>
      ))}
    </Stack>
  );
}
