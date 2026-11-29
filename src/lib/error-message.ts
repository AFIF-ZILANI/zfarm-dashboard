/**
 * Turns what the server (or the network) says into a sentence an admin can act on. The server's own
 * business-rule messages ("Only 3 bottles left in this lot") are already written for people and pass
 * through; its generic ones ("Validation failed", "batch_code already in use", "PaymentInstrument not
 * found", "An unexpected error occurred") are rewritten here. ApiError runs every message through this,
 * so every toast, form and page shows the same wording.
 */

/** Database/API names people never see, in the words the dashboard uses. */
const NAMES: Record<string, string> = {
  PaymentInstrument: "farm account",
  instrument: "farm account",
  paid_from_instrument_id: "account it was paid from",
  paid_to_instrument_id: "account the money went into",
  from_instrument_id: "account it was paid from",
  to_instrument_id: "account the money went into",
  StockUnit: "QR code",
  EmployeeTaskAssignment: "task",
  Task: "task type",
  Admin: "admin",
  Item: "item",
  ItemUnit: "unit",
  Warehouse: "warehouse",
  House: "house",
  Batch: "batch",
  Employee: "employee",
  Supplier: "supplier",
  Customer: "customer",
  Doctor: "doctor",
  Purchase: "purchase",
  Sale: "sale",
  Loan: "loan",
  Expense: "expense",
  mobile: "mobile number",
  email: "email",
  batch_code: "batch code",
  invoice_no: "invoice number",
  name: "name",
  code: "code",
  label: "name",
  number: "house number",
};

/** An audit-log table name for people: "StockUnit" -> "QR code", "Batches" -> "Batch", "FarmSettings" -> "Farm settings". */
export function tableLabel(table: string): string {
  const label = fieldLabel(table.replace(/ches$/, "ch").replace(/(?<!Setting|s)s$/, ""));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "purchase_item_id" -> "purchase item", "items.0.unit_price" -> "line 1 unit price", "PaymentInstrument" -> "farm account". */
export function fieldLabel(key: string): string {
  const parts = key.split(".");
  const last = parts.at(-1) ?? key;
  const index = parts.find((p) => /^\d+$/.test(p));
  const base =
    NAMES[last] ??
    last
      .replace(/_id$/, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .toLowerCase();
  return index !== undefined ? `line ${Number(index) + 1} ${base}` : base;
}

/** Zod's stock wording ("Expected number, received nan", "Invalid uuid") as plain words; our own schema messages pass. */
export function friendlyFieldMessage(message: string): string {
  const m = message.trim();
  if (/^required$/i.test(m) || /received undefined|received null/i.test(m)) return "is required";
  if (/expected number|received nan|invalid number/i.test(m)) return "must be a number";
  if (/invalid (uuid|cuid|id)/i.test(m) || /invalid enum value|invalid option|invalid input: expected one of/i.test(m))
    return "isn't one of the choices — pick it again";
  if (/invalid date|invalid datetime/i.test(m)) return "isn't a valid date";
  if (/invalid email/i.test(m)) return "isn't a valid email address";
  if (/too small|greater than/i.test(m)) return "is too small";
  if (/too big|less than/i.test(m)) return "is too big";
  if (/^(expected|invalid input)/i.test(m)) return "isn't valid";
  return m;
}

type ErrorParts = { status: number; detail: string; fields?: Record<string, string> };

/** A message is "generic" when it describes the HTTP failure rather than the farm problem. */
const GENERIC = [/^request failed/i, /^an unexpected error/i, /^internal server error/i, /^bad request$/i, /^forbidden$/i];

export function friendlyErrorMessage({ status, detail, fields }: ErrorParts): string {
  const d = (detail ?? "").trim();

  if (status === 0) return "Can't reach the server. Check your internet connection and try again.";
  if (status === 401) {
    // Only a missing/expired session is "sign in again"; a wrong password or a change-password check says so itself.
    if (/^invalid email or password/i.test(d)) return "That email and password don't match. Check both and try again.";
    if (!d || /^(authentication required|unauthorized)$/i.test(d)) return "Your session has ended. Sign in again to continue.";
    return d;
  }
  if (status === 403) return "You don't have permission to do that. Ask the farm owner if you need it.";
  if (status === 429) {
    // The login lockout sends its own sentence; the global limiter sends a bare "Too many requests".
    return /^too many requests\b\.?$/i.test(d) || !d
      ? "Too many requests in a short time. Wait a minute, then try again."
      : d;
  }
  if (status >= 500) {
    if (status === 502 || status === 504) return "The server didn't answer in time. Wait a moment and try again.";
    if (status === 503 && d && !GENERIC.some((g) => g.test(d))) return d;
    return "Something went wrong on the server, so this didn't go through. Try again, and if it keeps happening, tell the developer.";
  }

  if (status === 400 && /^validation failed$/i.test(d)) {
    const first = fields ? Object.entries(fields).find(([k]) => k !== "_root") : undefined;
    if (first) {
      const [key, msg] = first;
      const friendly = friendlyFieldMessage(msg);
      const label = fieldLabel(key);
      // Our own schema messages are sentences ("Must be positive") that still need the field named; Zod's are fragments.
      return friendly === msg.trim()
        ? `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${friendly}`
        : `Check the ${label}: it ${friendly}.`;
    }
    if (fields?._root) return friendlyFieldMessage(fields._root);
    return "Some details aren't filled in correctly. Check the form and try again.";
  }

  const alreadyUsed = d.match(/^(.+) already in use$/i);
  if (alreadyUsed) {
    const names = alreadyUsed[1]!.split(/,\s*/).map(fieldLabel).filter((n) => n !== "field");
    return names.length
      ? `That ${names.join(" and ")} is already used by another record. Use a different one.`
      : "Something with these details already exists. Change it and try again.";
  }
  if (/does not reference an existing record|related record referenced in this request does not exist/i.test(d))
    return "Something you picked no longer exists (it may have just been removed). Refresh the page and pick it again.";

  const route = d.match(/^Route (GET|POST|PATCH|PUT|DELETE) \S+ not found$/i);
  if (route) return "The server doesn't support this yet. Refresh the page; if it keeps happening, the server needs updating.";

  const missing = d.match(/^([A-Za-z ]+) not found$/);
  if (missing) {
    const raw = missing[1]!.trim();
    const name = raw.includes(" ") ? raw.toLowerCase() : fieldLabel(raw);
    return `This ${name} doesn't exist any more. It may have been removed — refresh the page.`;
  }

  if (!d || GENERIC.some((g) => g.test(d))) {
    if (status === 404) return "We couldn't find that. It may have been removed — refresh the page.";
    if (status === 409) return "This changed since you opened it. Refresh the page and try again.";
    return "That didn't go through. Check the details and try again.";
  }
  return d;
}
