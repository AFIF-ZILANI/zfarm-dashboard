import { Ban, Loader2, RotateCcw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Action = "activate" | "deactivate" | "delete";

type BulkActionsProps = {
  count: number;
  /** Which action is running, to spin its button and lock the rest. */
  busy: Action | null;
  /** Shown only when the selection holds a row it applies to. */
  canActivate: boolean;
  canDeactivate: boolean;
  /** Why delete is off for this selection (e.g. employees hold the role); undefined = allowed. */
  deleteBlocked?: string;
  onActivate: () => void;
  onDeactivate: () => void;
  onDelete: () => void;
  onClear: () => void;
};

/** Replaces a card's "Add" button while rows are ticked: what's selected and what can be done to all of it. */
export function BulkActions({ count, busy, canActivate, canDeactivate, deleteBlocked, onActivate, onDeactivate, onDelete, onClear }: BulkActionsProps) {
  const spin = (a: Action, Icon: typeof Ban) => (busy === a ? <Loader2 className="animate-spin" /> : <Icon />);
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5" role="toolbar" aria-label={`${count} selected`}>
      <span className="mr-1 text-sm font-medium tabular-nums">{count} selected</span>
      {canActivate && (
        <Button size="sm" variant="outline" disabled={!!busy} onClick={onActivate}>
          {spin("activate", RotateCcw)}
          Reactivate
        </Button>
      )}
      {canDeactivate && (
        <Button size="sm" variant="outline" disabled={!!busy} onClick={onDeactivate}>
          {spin("deactivate", Ban)}
          Deactivate
        </Button>
      )}
      <Button size="sm" variant="destructive" disabled={!!busy || !!deleteBlocked} title={deleteBlocked} onClick={onDelete}>
        {spin("delete", Trash2)}
        Delete
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Clear selection" disabled={!!busy} onClick={onClear}>
        <X />
      </Button>
    </div>
  );
}
