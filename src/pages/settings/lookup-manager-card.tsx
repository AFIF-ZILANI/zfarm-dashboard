import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, type Column } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { useConfirm } from "@/components/shared/confirm-dialog";
import { activeStatus } from "@/components/shared/status-tone";
import { usePostData, usePatchData, useDelete, useAllRows } from "@/lib/api";
import type { LookupRow } from "@/pages/settings/lookup-types";
import { BulkActions } from "@/pages/settings/bulk-actions";
import { nameList, runEach } from "@/pages/settings/bulk-run";

/** Mirrors server/src/lib/code-gen.ts's generateCode exactly -- cosmetic
 * preview only, the server always recomputes and validates for real. */
function previewCode(label: string): string {
  return label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .replace(/\s+/g, "_");
}

/** Filters keystrokes to letters, digits, and spaces -- keeps what's on
 * screen close to what previewCode will produce. Not the source of truth;
 * the server-side regex/uniqueness check is. */
function filterLabelInput(value: string): string {
  return value.replace(/[^a-zA-Z0-9 ]/g, "");
}

type LookupManagerCardProps = {
  title: string;
  singular: string;
  endpoint: string;
  queryKey: string;
  icon: LucideIcon;
  /** Names in any script with decimals (units: "Bag 12.5kg", "ছোট বস্তা"), not just letters and digits. */
  freeLabel?: boolean;
};

export function LookupManagerCard({ title, singular, endpoint, queryKey, icon: Icon, freeLabel = false }: LookupManagerCardProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<LookupRow | undefined>(undefined);
  const [label, setLabel] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"activate" | "deactivate" | "delete" | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<LookupRow>(endpoint);
  const rows = data?.results ?? [];
  const activeCount = rows.filter((r) => r.is_active).length;
  // Rows that left the list (deleted, refetched away) drop out of the selection on their own.
  const selected = rows.filter((r) => selectedIds.has(r.id));

  const create = usePostData<LookupRow, { label: string }>(endpoint, [queryKey]);
  const update = usePatchData<LookupRow, { id: string; label: string }>(
    (vars) => `${endpoint}/${vars.id}`,
    [queryKey]
  );
  const deactivate = usePostData<LookupRow, string>((id) => `${endpoint}/${id}/deactivate`, [queryKey]);
  const reactivate = usePostData<LookupRow, string>((id) => `${endpoint}/${id}/reactivate`, [queryKey]);
  const remove = useDelete<null, string>((id) => `${endpoint}/${id}`, [queryKey]);
  const saving = create.isPending || update.isPending;

  const openCreate = () => {
    setEditingRow(undefined);
    setLabel("");
    setFormOpen(true);
  };
  const openEdit = (row: LookupRow) => {
    setEditingRow(row);
    setLabel(row.label);
    setFormOpen(true);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || saving) return;
    if (editingRow) {
      update.mutate(
        { id: editingRow.id, label },
        {
          onSuccess: () => {
            toast.success(`${singular} renamed to "${label.trim()}"`);
            setFormOpen(false);
          },
          onError: (error) => toast.error(`Couldn't rename ${singular.toLowerCase()}`, { description: error.message }),
        }
      );
    } else {
      create.mutate(
        { label },
        {
          onSuccess: () => {
            toast.success(`"${label.trim()}" added`);
            setFormOpen(false);
          },
          onError: (error) => toast.error(`Couldn't add ${singular.toLowerCase()}`, { description: error.message }),
        }
      );
    }
  };

  const quoted = (list: LookupRow[]) => nameList(list.map((r) => `"${r.label}"`));

  const setActive = async (active: boolean) => {
    const targets = selected.filter((r) => r.is_active !== active);
    setBusy(active ? "activate" : "deactivate");
    const { done, failed } = await runEach(targets, (r) => (active ? reactivate : deactivate).mutateAsync(r.id));
    setBusy(null);
    if (done.length) toast.success(`${quoted(done)} ${active ? "reactivated" : "deactivated"}`);
    if (failed.length)
      toast.error(`Couldn't ${active ? "reactivate" : "deactivate"} ${quoted(failed.map((f) => f.row))}`, {
        description: failed[0]!.error.message,
      });
    setSelectedIds(new Set(failed.map((f) => f.row.id)));
  };

  const onDelete = async () => {
    const n = selected.length;
    const ok = await confirm({
      title: n === 1 ? `Delete "${selected[0]!.label}"?` : `Delete ${n} ${title.toLowerCase()}?`,
      description: `${n === 1 ? "It" : quoted(selected)} will be removed for good. Anything already used in records can't be deleted. Deactivate those instead so old records keep their label.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setBusy("delete");
    const { done, failed } = await runEach(selected, (r) => remove.mutateAsync(r.id));
    setBusy(null);
    if (done.length) toast.success(`${quoted(done)} deleted`);
    if (failed.length)
      toast.error(`Couldn't delete ${quoted(failed.map((f) => f.row))}`, {
        description: `${failed[0]!.error.message} They're still selected, so you can deactivate them instead.`,
      });
    // Keep what failed ticked: the next move is usually Deactivate.
    setSelectedIds(new Set(failed.map((f) => f.row.id)));
  };

  const columns: Column<LookupRow>[] = [
    {
      key: "label",
      header: "Name",
      render: (r) => <span className={r.is_active ? "font-medium" : "text-muted-foreground"}>{r.label}</span>,
    },
    { key: "code", header: "Code", render: (r) => <code className="font-mono text-xs text-muted-foreground">{r.code}</code> },
    {
      key: "status",
      header: "Status",
      render: (r) => {
        const { tone, label: statusLabel } = activeStatus(r.is_active);
        return <StatusBadge tone={tone} label={statusLabel} />;
      },
    },
    {
      key: "actions",
      header: "",
      render: (r) => (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={`Rename ${r.label}`}
          title="Rename"
          onClick={() => openEdit(r)}
        >
          <Pencil />
        </Button>
      ),
      className: "w-12 text-right",
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {isLoading || listError
            ? "\u00a0"
            : rows.length === 0
              ? "None yet"
              : `${activeCount} active${rows.length > activeCount ? ` · ${rows.length - activeCount} inactive` : ""}`}
        </CardDescription>
        <CardAction>
          {selected.length > 0 ? (
            <BulkActions
              count={selected.length}
              busy={busy}
              canActivate={selected.some((r) => !r.is_active)}
              canDeactivate={selected.some((r) => r.is_active)}
              onActivate={() => void setActive(true)}
              onDeactivate={() => void setActive(false)}
              onDelete={() => void onDelete()}
              onClear={() => setSelectedIds(new Set())}
            />
          ) : (
            <Button size="sm" variant="outline" onClick={openCreate}>
              <Plus />
              Add
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          exportable={false}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          isLoading={isLoading}
          error={listError}
          onRetry={refetchList}
          noun={title.toLowerCase()}
          empty={{
            icon: Icon,
            title: `No ${title.toLowerCase()} yet`,
            description: `They show up in the ${singular.toLowerCase()} dropdowns once added.`,
            action: { label: `Add ${singular.toLowerCase()}`, onClick: openCreate },
          }}
        />
      </CardContent>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{editingRow ? `Rename ${singular.toLowerCase()}` : `Add ${singular.toLowerCase()}`}</DialogTitle>
              {editingRow && (
                <DialogDescription>The code stays {editingRow.code}, so records that use it keep working.</DialogDescription>
              )}
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lookup-label">Name</Label>
              <Input
                id="lookup-label"
                value={label}
                maxLength={freeLabel ? 40 : undefined}
                onChange={(e) => setLabel(freeLabel ? e.target.value : filterLabelInput(e.target.value))}
                autoFocus
              />
              {label.trim() && !freeLabel && !editingRow && (
                <p className="text-xs text-muted-foreground">
                  Code: <code className="font-mono">{previewCode(label) || "—"}</code>
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!label.trim() || saving}>
                {saving && <Loader2 className="animate-spin" />}
                {saving ? "Saving…" : editingRow ? "Save" : "Add"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </Card>
  );
}
