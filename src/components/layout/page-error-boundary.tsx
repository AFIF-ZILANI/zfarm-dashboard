import { Component, type ReactNode } from "react";
import { Bug, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode };
type State = { error: Error | null };

/**
 * One page crashing (a bad record, a code bug) used to blank the whole dashboard. This keeps the sidebar
 * and top bar, says what happened, and lets the admin carry on. AppShell keys it on the path, so moving to
 * another page clears it.
 */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[page crashed]", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-destructive/10">
          <Bug className="size-5 text-destructive" aria-hidden />
        </span>
        <div className="max-w-md space-y-1">
          <p className="text-sm font-medium">This page ran into a problem</p>
          <p className="text-sm text-muted-foreground">
            Nothing you saved earlier is affected. Reload to try again, or open another page from the menu. If it keeps
            happening, tell the developer which page it was.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => this.setState({ error: null })}>
            Try again
          </Button>
          <Button size="sm" onClick={() => window.location.reload()}>
            <RotateCw />
            Reload page
          </Button>
        </div>
        <details className="max-w-lg text-left text-xs text-muted-foreground">
          <summary className="cursor-pointer">Technical details</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words">{this.state.error.message}</pre>
        </details>
      </div>
    );
  }
}
