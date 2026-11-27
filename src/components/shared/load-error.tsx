import { useState } from "react";
import { ArrowLeft, CloudOff, Loader2, RotateCw, SearchX, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

type LoadErrorProps = {
  /** What failed to load, as people say it: "suppliers", "this batch". */
  what: string;
  error?: ApiError | Error | null;
  onRetry?: () => unknown;
  /** For a detail page: where "Back" goes, e.g. { label: "Back to batches", onClick }. */
  back?: { label: string; onClick: () => void };
  /** Smaller, for inside a card or a table. */
  compact?: boolean;
  className?: string;
};

/**
 * Shown in place of data that didn't arrive -- never an empty "No X yet", which would tell the admin
 * there is nothing when there may be plenty. Says what failed, why in plain words, and offers Try again.
 */
export function LoadError({ what, error, onRetry, back, compact, className }: LoadErrorProps) {
  const [retrying, setRetrying] = useState(false);
  const status = error && "status" in error ? (error as ApiError).status : undefined;
  const missing = status === 404;
  const Icon = missing ? SearchX : status === 403 ? ShieldOff : CloudOff;
  const title = missing ? `Couldn't find ${what}` : `Couldn't load ${what}`;
  const message = error?.message || "Something stopped it from loading. Try again in a moment.";

  const retry = async () => {
    if (!onRetry) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border text-center",
        compact ? "px-4 py-8" : "px-6 py-16",
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-destructive/10">
        <Icon className="size-5 text-destructive" aria-hidden />
      </span>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      {(onRetry || back) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {back && (
            <Button size="sm" variant="outline" onClick={back.onClick}>
              <ArrowLeft />
              {back.label}
            </Button>
          )}
          {/* A 404 won't fix itself, so it gets Back, not Try again. */}
          {onRetry && !missing && (
            <Button size="sm" onClick={() => void retry()} disabled={retrying}>
              {retrying ? <Loader2 className="animate-spin" /> : <RotateCw />}
              Try again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
