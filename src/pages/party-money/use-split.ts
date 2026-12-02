import { useState } from "react";
import { advanceOf, splitBody, splitOldestFirst, splitProblem, type Party, type Split } from "@/pages/party-money/supplier-split";
import type { CustomerDues } from "@/pages/customers/customer-money-types";
import type { SupplierDues } from "@/pages/suppliers/supplier-money-types";

export type PartyDues = SupplierDues | CustomerDues;

const shown = (v: number | undefined) => (v ? String(v) : "");

/** How `total` is shared over what a supplier or customer owes: oldest first, until the owner changes a part. */
export function useSplit(total: number, dues: PartyDues, party: Party) {
  // Null until a part is changed: then that split stands, whatever the total becomes.
  const [edited, setEdited] = useState<{ opening: string; bills: Record<string, string> } | null>(null);

  const openingLeft = parseFloat(dues.opening_left);
  const open: { id: string; due: string; ref_type?: string }[] = dues.bills;
  const bills = open.map((b) => ({ id: b.id, due: parseFloat(b.due) }));
  const auto = splitOldestFirst(total, openingLeft, bills);
  const split: Split = edited
    ? {
        opening: Number(edited.opening) || 0,
        bills: Object.fromEntries(Object.entries(edited.bills).map(([id, v]) => [id, Number(v) || 0])),
      }
    : auto;
  const refTypeOf = new Map(open.flatMap((b) => (b.ref_type ? [[b.id, b.ref_type] as const] : [])));
  const startEdit = () => edited ?? { opening: shown(auto.opening), bills: Object.fromEntries(bills.map((b) => [b.id, shown(auto.bills[b.id])])) };

  return {
    openingLeft,
    owed: Math.round((openingLeft + bills.reduce((s, b) => s + b.due, 0)) * 100) / 100,
    /** What the split leaves over. */
    left: advanceOf(total, split),
    problem: splitProblem(total, openingLeft, bills, split, party),
    /** Exactly what's on screen: if a due changed meanwhile the server refuses rather than re-splitting. */
    body: splitBody(party, split, refTypeOf),
    isEdited: edited !== null,
    reset: () => setEdited(null),
    openingValue: edited ? edited.opening : shown(auto.opening),
    billValue: (id: string) => (edited ? (edited.bills[id] ?? "") : shown(auto.bills[id])),
    editOpening: (v: string) => setEdited({ ...startEdit(), opening: v }),
    editBill: (id: string, v: string) => {
      const base = startEdit();
      setEdited({ ...base, bills: { ...base.bills, [id]: v } });
    },
  };
}
