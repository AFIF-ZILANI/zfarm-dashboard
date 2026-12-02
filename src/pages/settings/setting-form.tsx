import type { FormEvent, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/shared/load-error";
import type { ApiError } from "@/lib/api";

type SettingFormProps = {
  title: string;
  description?: ReactNode;
  /** The query behind the saved value. Omit when the value is already in hand (e.g. from /auth/me). */
  load?: {
    isLoading: boolean;
    error: ApiError | null;
    refetch: () => unknown;
    what: string;
  };
  dirty: boolean;
  /** Valid and changed. */
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  /** Shown left of the buttons while nothing is unsaved. */
  hint?: ReactNode;
  children: ReactNode;
};

/** One farm-wide setting: what it is, the control, and a save bar. Enter saves; Discard puts the saved value back. */
export function SettingForm({
  title,
  description,
  load,
  dirty,
  canSave,
  saving,
  onSave,
  onDiscard,
  hint,
  children,
}: SettingFormProps) {
  if (load?.isLoading) {
    return (
      <Card aria-busy className="max-w-3xl">
        <CardHeader>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-full max-w-md" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-9 w-44" />
        </CardContent>
      </Card>
    );
  }
  if (load?.error) return <LoadError className="max-w-3xl" what={load.what} error={load.error} onRetry={load.refetch} />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canSave && !saving) onSave();
  };

  return (
    <Card className="max-w-3xl">
      <form onSubmit={submit} noValidate className="flex flex-col gap-(--card-spacing)">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
        <CardFooter className="flex-wrap justify-between gap-3">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {dirty ? <span className="font-medium text-foreground">Unsaved changes</span> : hint}
          </p>
          <div className="ml-auto flex gap-2">
            {dirty && (
              <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
                Discard
              </Button>
            )}
            <Button type="submit" size="sm" disabled={!canSave || saving}>
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </CardFooter>
      </form>
    </Card>
  );
}
