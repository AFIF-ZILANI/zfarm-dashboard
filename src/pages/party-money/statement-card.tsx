import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Printer, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, type Column } from "@/components/shared/data-table";
import { useGetData } from "@/lib/api";
import { printSheet } from "@/lib/print";
import { cn, formatDate, formatTk } from "@/lib/utils";
import { CustomerPaymentDetailDialog } from "@/pages/customers/remove-payment-dialog";
import { customerWords, type CustomerStatement, type CustomerStatementLine } from "@/pages/customers/customer-money-types";
import type { Party } from "@/pages/party-money/supplier-split";
import type { StatementLine as SupplierLine, SupplierStatement } from "@/pages/suppliers/supplier-money-types";
import { PaymentDetailDialog } from "@/pages/suppliers/remove-payment-dialog";

const FORWARD = "brought-forward";
const balanceText = (v: string) => (parseFloat(v) < 0 ? `${formatTk(-parseFloat(v))} advance` : formatTk(v));

type Line = SupplierLine | CustomerStatementLine;
/** What the table reads: the same on both, and all a "Brought forward" row has. */
type Row = Pick<Line, "id" | "kind" | "date" | "label" | "adds" | "paid" | "balance" | "account" | "transaction_ref" | "note" | "settled">;

/** The bill, sale or bird sale a line is about, to open on click. A customer's Return and Money given back rows are about a sale too. */
const billPath = (l: Line) =>
  "purchase_id" in l
    ? l.purchase_id
      ? `/purchases/${l.purchase_id}`
      : null
    : l.ref_type === "SALE"
      ? `/sales/${l.ref_id}`
      : l.ref_type === "BIRD_SALE"
        ? `/sales/birds/${l.ref_id}`
        : null;

/** The khata of a supplier or a customer: every bill or sale and payment in date order, with the balance after each. */
export function StatementCard({ party, partyId, partyName }: { party: Party; partyId: string; partyName: string }) {
  const base = party === "supplier" ? "suppliers" : "customers";
  const navigate = useNavigate();
  const sheet = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openLine, setOpenLine] = useState<Line | null>(null);

  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const { data, isLoading, error, refetch } = useGetData<SupplierStatement | CustomerStatement>(`/${base}/${partyId}/statement?${query}`, [
    base,
    partyId,
    "statement",
    from,
    to,
  ]);

  const lines: Line[] = data?.lines ?? [];
  const forward = data?.brought_forward ?? "0";
  // Only a range that starts after something happened has a balance to bring in.
  const rows: Row[] =
    from && parseFloat(forward) !== 0
      ? [
          {
            id: FORWARD,
            kind: "OPENING",
            date: from,
            label: "Brought forward",
            adds: null,
            paid: null,
            balance: forward,
            account: null,
            transaction_ref: null,
            note: null,
            settled: [],
          },
          ...lines,
        ]
      : lines;

  // The server's "Old balance" reads "Owed before FMS" on a customer's khata.
  const labelOf = (l: Row) => (party === "customer" ? customerWords(l.label) : l.label);
  const detail = (l: Row) =>
    [l.account, l.transaction_ref && `ref ${l.transaction_ref}`, l.note].filter(Boolean).join(", ");

  // No sortValue on any column: a running balance only reads in date order.
  const columns: Column<Row>[] = [
    { key: "date", header: "Date", render: (l) => <span className="tabular-nums">{formatDate(l.date)}</span>, exportValue: (l) => l.date.slice(0, 10) },
    {
      key: "what",
      header: "What",
      render: (l) => (
        <span className="block">
          <span className={cn((l.kind === "BILL" || l.kind === "SALE" || l.kind === "BIRD_SALE" || l.id === FORWARD) && "font-medium")}>{labelOf(l)}</span>
          {detail(l) && <span className="block text-xs text-muted-foreground">{detail(l)}</span>}
        </span>
      ),
      exportValue: (l) => [labelOf(l), detail(l)].filter(Boolean).join(", "),
    },
    { key: "adds", header: party === "supplier" ? "Bill" : "Sale", numeric: true, render: (l) => (l.adds ? formatTk(l.adds) : ""), exportValue: (l) => l.adds },
    { key: "paid", header: party === "supplier" ? "Paid" : "Received or returned", numeric: true, render: (l) => (l.paid ? formatTk(l.paid) : ""), exportValue: (l) => l.paid },
    {
      key: "balance",
      header: "Balance",
      numeric: true,
      render: (l) => <span className={cn("font-semibold", parseFloat(l.balance) < 0 && "text-success")}>{balanceText(l.balance)}</span>,
      exportValue: (l) => l.balance,
    },
  ];

  const print = () => sheet.current && printSheet(sheet.current);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
        <CardTitle className="text-base">Statement</CardTitle>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="st_from" className="text-xs">
              From
            </Label>
            <Input id="st_from" type="date" className="w-40" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="st_to" className="text-xs">
              To
            </Label>
            <Input id="st_to" type="date" className="w-40" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button variant="outline" onClick={print} disabled={rows.length === 0}>
            <Printer />
            Print
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div>
          <div ref={sheet} id="printable-statement">
            <div className="mb-4 hidden print:block">
              <p className="text-lg font-semibold">Statement with {partyName}</p>
              <p className="text-sm">
                {from || to ? `${from ? formatDate(from) : "Start"} to ${to ? formatDate(to) : "today"}` : "All dates"}
              </p>
              <p className="text-sm font-medium">Closing balance {balanceText(data?.closing ?? "0")}</p>
            </div>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(l) => l.id}
              isLoading={isLoading}
              error={error}
              onRetry={refetch}
              noun="the statement"
              paginate={false}
              exportName={`Statement ${partyName}`}
              onRowClick={(row) => {
                const l = lines.find((x) => x.id === row.id);
                if (!l) return;
                if (l.kind === "PAYMENT" || l.kind === "REFUND" || l.kind === "ADVANCE_REFUND") setOpenLine(l);
                else {
                  const path = billPath(l);
                  if (path) void navigate(path);
                }
              }}
              empty={{
                icon: Receipt,
                title: from || to ? "Nothing in these dates" : party === "supplier" ? "No bills or payments yet" : "No sales or payments yet",
              }}
            />
          </div>
        </div>
      </CardContent>
      <PaymentDetailDialog supplierId={partyId} line={openLine && "supplier_payment_id" in openLine ? openLine : null} onClose={() => setOpenLine(null)} />
      <CustomerPaymentDetailDialog customerId={partyId} line={openLine && "customer_payment_id" in openLine ? openLine : null} onClose={() => setOpenLine(null)} />
    </Card>
  );
}
