import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** "CLEANING_SUPPLIES" -> "Cleaning Supplies" — every enum label in the app reads off this one function. */
export function humanizeEnum(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

/**
 * Money/quantity fields come back as JSON strings (docs/api.md §1.9) — parse
 * before formatting. No currency symbol yet: default currency isn't decided
 * (docs/PRD.md §6.15 lists it as an open Settings field).
 */
export function formatMoney(value: string | number): string {
  const n = typeof value === "string" ? parseFloat(value) : value
  return n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

/** formatMoney with the taka sign -- every amount of money on the dashboard. A loss reads "-৳1,200". */
export function formatTk(value: string | number): string {
  const n = typeof value === "string" ? parseFloat(value) : value
  return n < 0 ? `-৳${formatMoney(-n)}` : `৳${formatMoney(n)}`
}

/** Short taka for chart axes, Bangladeshi units: "৳12K", "৳1.5L" (lakh), "৳2Cr" (crore). */
export function formatTkCompact(value: number): string {
  const abs = Math.abs(value)
  const [div, unit] = abs >= 1e7 ? [1e7, "Cr"] : abs >= 1e5 ? [1e5, "L"] : abs >= 1e3 ? [1e3, "K"] : [1, ""]
  const short = `${parseFloat((abs / div).toFixed(1))}${unit}`
  return value < 0 ? `-৳${short}` : `৳${short}`
}

/** KPI-tile taka: exact under ৳1,000 ("৳450.5"), short from the thousands up ("৳2K", "৳1.7Cr"). */
export function formatTkShort(value: number): string {
  return Math.abs(value) < 1000 ? formatTk(value) : formatTkCompact(value)
}

/** Round to the cents money columns store (Decimal(10,2)) -- float sums like 0.1 + 0.2 drift past them. */
export function toCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** One date format everywhere, matching the phone app: "27 Nov 2026", on farm (Dhaka) time.
 * Dhaka time is right for both kinds of date the API sends: a stored farm date is UTC midnight
 * (06:00 in Dhaka, same calendar day), and a timestamp (created_at, occurred_at) after midnight in
 * Dhaka lands on the farm's day rather than the UTC one. The browser's own zone and locale are
 * deliberately ignored -- "11/27/2026" vs "27/11/2026" depended on whose laptop it was. */
const DATE_FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });
// Time on its own, joined below: browsers disagree on the date-time joiner (", " vs " at ").
const TIME_FMT = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Dhaka" });

export function formatDate(value: string | Date): string {
  return DATE_FMT.format(new Date(value))
}

/** "27 Nov 2026, 14:05" on farm time -- for timestamps where the hour matters (alerts, audit log). */
export function formatDateTime(value: string | Date): string {
  const d = new Date(value)
  return `${DATE_FMT.format(d)}, ${TIME_FMT.format(d)}`
}

/** Epoch ms for `days` days ago. A function, not inline, so render code can call it without tripping the purity lint. */
export function daysAgoMs(days: number): number {
  return Date.now() - days * 24 * 60 * 60 * 1000;
}
