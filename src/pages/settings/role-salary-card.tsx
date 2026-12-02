import { useState } from "react";
import { Loader2, Pencil, Plus, Users } from "lucide-react";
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
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/utils/NumaricInput";
import { DataTable, type Column } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { useConfirm } from "@/components/shared/confirm-dialog";
import { activeStatus } from "@/components/shared/status-tone";
import { usePostData, usePatchData, useDelete, useAllRows } from "@/lib/api";
import { formatTk } from "@/lib/utils";
import { FIXED_WAGE_RATIO, type EmployeeRoleConfig } from "@/pages/employees/types";
import { BulkActions } from "@/pages/settings/bulk-actions";
import { nameList, runEach } from "@/pages/settings/bulk-run";

export function RoleSalaryCard() {
  const [formOpen, setFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<EmployeeRoleConfig | undefined>(undefined);
  const [label, setLabel] = useState("");
  const [salary, setSalary] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"activate" | "deactivate" | "delete" | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<EmployeeRoleConfig>("/employee-roles");
  const rows = data?.results ?? [];
  const selected = rows.filter((r) => selectedIds.has(r.id));
  const held = selected.filter((r) => r.employee_count > 0);

  const create = usePostData<EmployeeRoleConfig, { label: string; reference_salary: number }>(
    "/employee-roles",
    ["employee-roles"]
  );
  const update = usePatchData<
    EmployeeRoleConfig,
    { id: string; label: string; reference_salary: number }
  >((vars) => `/employee-roles/${vars.id}`, ["employee-roles"]);
  const deactivate = usePostData<EmployeeRoleConfig, string>(
    (id) => `/employee-roles/${id}/deactivate`,
    ["employee-roles"]
  );
  const reactivate = usePostData<EmployeeRoleConfig, string>(
    (id) => `/employee-roles/${id}/reactivate`,
    ["employee-roles"]
  );
  const remove = useDelete<null, string>((id) => `/employee-roles/${id}`, ["employee-roles"]);
  const saving = create.isPending || update.isPending;
  const salaryChanged = !!editingRole && Number(salary) !== Number(editingRole.reference_salary);

  const openCreate = () => {
    setEditingRole(undefined);
    setLabel("");
    setSalary("");
    setFormOpen(true);
  };
  const openEdit = (row: EmployeeRoleConfig) => {
    setEditingRole(row);
    setLabel(row.label);
    setSalary(row.reference_salary);
    setFormOpen(true);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !Number(salary) || saving) return;
    const vars = { label: label.trim(), reference_salary: Number(salary) };
    if (editingRole) {
      update.mutate(
        { id: editingRole.id, ...vars },
        {
          onSuccess: () => {
            toast.success(`${vars.label} saved`);
            setFormOpen(false);
          },
          onError: (error) => toast.error("Couldn't save the role", { description: error.message }),
        }
      );
    } else {
      create.mutate(vars, {
        onSuccess: () => {
          toast.success(`${vars.label} added`);
          setFormOpen(false);
        },
        onError: (error) => toast.error("Couldn't add the role", { description: error.message }),
      });
    }
  };

  const names = (list: EmployeeRoleConfig[]) => nameList(list.map((r) => r.label));

  const setActive = async (active: boolean) => {
    const targets = selected.filter((r) => r.is_active !== active);
    setBusy(active ? "activate" : "deactivate");
    const { done, failed } = await runEach(targets, (r) => (active ? reactivate : deactivate).mutateAsync(r.id));
    setBusy(null);
    if (done.length) toast.success(`${names(done)} ${active ? "reactivated" : "deactivated"}`);
    if (failed.length)
      toast.error(`Couldn't ${active ? "reactivate" : "deactivate"} ${names(failed.map((f) => f.row))}`, {
        description: failed[0]!.error.message,
      });
    setSelectedIds(new Set(failed.map((f) => f.row.id)));
  };

  const onDelete = async () => {
    const n = selected.length;
    const ok = await confirm({
      title: n === 1 ? `Delete ${selected[0]!.label}?` : `Delete ${n} roles?`,
      description: `${n === 1 ? "It" : names(selected)} will be removed for good. This can't be undone.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setBusy("delete");
    const { done, failed } = await runEach(selected, (r) => remove.mutateAsync(r.id));
    setBusy(null);
    if (done.length) toast.success(`${names(done)} deleted`);
    // The 409 "still in use" message is already worded well server-side -- shown as-is.
    if (failed.length)
      toast.error(`Couldn't delete ${names(failed.map((f) => f.row))}`, { description: failed[0]!.error.message });
    setSelectedIds(new Set(failed.map((f) => f.row.id)));
  };

  const columns: Column<EmployeeRoleConfig>[] = [
    {
      key: "label",
      header: "Role",
      render: (r) => <span className={r.is_active ? "font-medium" : "text-muted-foreground"}>{r.label}</span>,
    },
    {
      key: "reference_salary",
      header: "Standard salary",
      render: (r) => <span className="font-medium">{formatTk(r.reference_salary)}</span>,
      numeric: true,
    },
    {
      key: "fixed_wage",
      header: "Fixed wage",
      render: (r) => (
        <span className="text-muted-foreground">
          {formatTk(Number(r.reference_salary) * FIXED_WAGE_RATIO)}
        </span>
      ),
      numeric: true,
    },
    { key: "employee_count", header: "Employees", render: (r) => r.employee_count, numeric: true },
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
          aria-label={`Edit ${r.label}`}
          title="Edit"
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
        <CardTitle>Standard pay by role</CardTitle>
        <CardDescription className="max-w-2xl">
          Everyone in a role is paid its standard salary unless their employee record sets their own. The fixed wage
          is the guaranteed part; the rest moves with performance.
        </CardDescription>
        <CardAction>
          {selected.length > 0 ? (
            <BulkActions
              count={selected.length}
              busy={busy}
              canActivate={selected.some((r) => !r.is_active)}
              canDeactivate={selected.some((r) => r.is_active)}
              deleteBlocked={held.length ? `Employees hold ${names(held)}. Deactivate instead.` : undefined}
              onActivate={() => void setActive(true)}
              onDeactivate={() => void setActive(false)}
              onDelete={() => void onDelete()}
              onClear={() => setSelectedIds(new Set())}
            />
          ) : (
            <Button size="sm" onClick={openCreate}>
              <Plus />
              Add role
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
          noun="roles"
          empty={{
            icon: Users,
            title: "No roles yet",
            description: "Add a role with its standard salary before hiring into it.",
            action: { label: "Add role", onClick: openCreate },
          }}
        />
      </CardContent>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{editingRole ? `Edit ${editingRole.label}` : "Add role"}</DialogTitle>
              {editingRole && (
                <DialogDescription>The code stays {editingRole.code}, so employees in this role keep it.</DialogDescription>
              )}
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="role-label">Role name</Label>
                <Input id="role-label" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="role-salary">Standard monthly salary (৳)</Label>
                <NumericInput
                  id="role-salary"
                  allowDecimal
                  decimalPlaces={2}
                  placeholder="15000"
                  value={salary}
                  onChange={(e) => setSalary(e.target.value)}
                />
                {Number(salary) > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Fixed wage {formatTk(Math.round(Number(salary) * FIXED_WAGE_RATIO))} a month.
                  </p>
                )}
              </div>
              {salaryChanged && editingRole.employee_count > 0 && (
                <Alert tone="warning" title="Changes pay from the next payroll">
                  Everyone in this role without their own salary moves to the new amount. Months already generated keep
                  the old figure.
                </Alert>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!label.trim() || !Number(salary) || saving}>
                {saving && <Loader2 className="animate-spin" />}
                {saving ? "Saving…" : editingRole ? "Save" : "Add role"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </Card>
  );
}
