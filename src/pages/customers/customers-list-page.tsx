import { useState } from "react";
import { useNavigate } from "react-router";
import { CheckCircle2, Plus, Star, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { KPICard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { activeStatus } from "@/components/shared/status-tone";
import { usePageTitle } from "@/components/layout/use-page-title";
import { useAllRows, useGetData } from "@/lib/api";
import { formatTk } from "@/lib/utils";
import type { CustomerBalance } from "@/pages/customers/customer-money-types";
import type { Customer } from "@/pages/customers/types";
import { CustomerFormDialog } from "@/pages/customers/customer-form-dialog";

export function CustomersListPage() {
  usePageTitle("Customers");
  const navigate = useNavigate();
  const [formOpen, setFormOpen] = useState(false);

  // limit=100 (the API max) rather than paging — small enough customer counts
  // in practice that this doubles as "fetch everything" for both the table and the stats below.
  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<Customer>("/customers");

  const { data: balances } = useGetData<CustomerBalance[]>("/customers/balances", ["customers", "balances"]);
  const balanceOf = (id: string) => {
    const b = balances?.find((x) => x.customer_id === id);
    return b ? { owed: parseFloat(b.owed), advance: parseFloat(b.advance) } : undefined;
  };

  const customers = data?.results ?? [];
  const totalCustomers = data?.total ?? customers.length;
  const activeCustomers = customers.filter((c) => c.is_active).length;
  const inactiveCustomers = customers.length - activeCustomers;

  const columns: Column<Customer>[] = [
    { key: "name", header: "Name", render: (c) => <span className="font-medium">{c.profile.name}</span> },
    { key: "company", header: "Company", render: (c) => c.company ?? "—" },
    { key: "mobile", header: "Mobile", render: (c) => c.profile.mobile },
    {
      key: "rating",
      header: "Rating",
      render: (c) =>
        c.rating ? (
          <span className="inline-flex items-center gap-1">
            <Star className="size-3.5 fill-warning text-warning" />
            {c.rating.toFixed(1)}
          </span>
        ) : (
          "—"
        ),
      numeric: true,
    },
    {
      key: "balance",
      header: "Balance",
      numeric: true,
      // Both can be true at once: an old sale still due while they hold an advance for the next.
      render: (c) => {
        const b = balanceOf(c.id);
        if (!b) return "—";
        return (
          <span className="block">
            {(b.owed > 0 || b.advance <= 0) && <span className="block">{formatTk(b.owed)}</span>}
            {b.advance > 0 && <span className="block text-success">Advance {formatTk(b.advance)}</span>}
          </span>
        );
      },
      sortValue: (c) => {
        const b = balanceOf(c.id);
        return b ? b.owed - b.advance : 0;
      },
      exportValue: (c) => {
        const b = balanceOf(c.id);
        return b ? b.owed - b.advance : null;
      },
    },
    {
      key: "status",
      header: "Status",
      render: (c) => {
        const { tone, label } = activeStatus(c.is_active);
        return <StatusBadge tone={tone} label={label} />;
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <KPICard label="Total customers" value={totalCustomers} icon={Users} isLoading={isLoading} isError={!!listError} />
        <KPICard label="Active" value={activeCustomers} icon={CheckCircle2} isLoading={isLoading} isError={!!listError} />
        <KPICard label="Inactive" value={inactiveCustomers} icon={XCircle} isLoading={isLoading} isError={!!listError} />
      </div>

      <div className="flex items-center justify-end">
        <Button onClick={() => setFormOpen(true)}>
          <Plus />
          Add customer
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={customers}
        totalCount={data?.total}
        rowKey={(c) => c.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        noun="customers"
        onRowClick={(c) => navigate(`/customers/${c.id}`)}
        empty={{
          icon: Users,
          title: "No customers yet",
          description: "Add your first customer to start recording sales.",
          action: { label: "Add customer", onClick: () => setFormOpen(true) },
        }}
      />

      <CustomerFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
