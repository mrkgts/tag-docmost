import { Component, ReactNode } from "react";
import { Alert, Code, Stack } from "@mantine/core";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

// Keeps a render error inside the Knowledge Agent feature from white-screening
// the whole app, and surfaces the message/stack so it can be diagnosed.
export class KaErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: any) {
    // eslint-disable-next-line no-console
    console.error("KnowledgeAgent crashed:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <Alert color="red" title="The Knowledge Agent view crashed">
          <Stack gap="xs">
            <div>{this.state.error.message}</div>
            <Code block>{this.state.error.stack}</Code>
          </Stack>
        </Alert>
      );
    }
    return this.props.children;
  }
}
