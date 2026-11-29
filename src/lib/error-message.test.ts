import { expect, test } from "bun:test";
import { fieldLabel, friendlyErrorMessage, friendlyFieldMessage, tableLabel } from "./error-message";

test("generic server messages become plain words", () => {
  expect(friendlyErrorMessage({ status: 0, detail: "Network request failed" })).toMatch(/internet connection/);
  expect(friendlyErrorMessage({ status: 500, detail: "An unexpected error occurred" })).toMatch(/went wrong on the server/);
  expect(friendlyErrorMessage({ status: 409, detail: "batch_code already in use" })).toBe(
    "That batch code is already used by another record. Use a different one.",
  );
  expect(friendlyErrorMessage({ status: 404, detail: "PaymentInstrument not found" })).toMatch(/^This farm account doesn't exist/);
  expect(friendlyErrorMessage({ status: 404, detail: "Disease case not found" })).toMatch(/^This disease case/);
  expect(friendlyErrorMessage({ status: 400, detail: "purchase_item_id does not reference an existing record" })).toMatch(/no longer exists/);
  expect(friendlyErrorMessage({ status: 429, detail: "Too many requests" })).toMatch(/Wait a minute/);
  expect(friendlyErrorMessage({ status: 401, detail: "Invalid email or password" })).toMatch(/don't match/);
  expect(friendlyErrorMessage({ status: 401, detail: "Authentication required" })).toMatch(/session has ended/);
  expect(friendlyErrorMessage({ status: 401, detail: "Current password is wrong" })).toBe("Current password is wrong");
});

test("validation failures name the field", () => {
  expect(
    friendlyErrorMessage({ status: 400, detail: "Validation failed", fields: { "items.0.quantity": "Expected number, received nan" } }),
  ).toBe("Check the line 1 quantity: it must be a number.");
  expect(friendlyErrorMessage({ status: 400, detail: "Validation failed", fields: { house_id: "Select a house" } })).toBe(
    "House: Select a house",
  );
  expect(friendlyErrorMessage({ status: 400, detail: "Validation failed" })).toMatch(/Check the form/);
});

test("business-rule messages pass through untouched", () => {
  const d = "Only 3 bottles left in this lot.";
  expect(friendlyErrorMessage({ status: 400, detail: d })).toBe(d);
  expect(friendlyErrorMessage({ status: 503, detail: "The database took too long and nothing was saved -- try again" })).toMatch(/database/);
});

test("helpers", () => {
  expect(fieldLabel("paid_from_instrument_id")).toBe("account it was paid from");
  expect(fieldLabel("purchase_item_id")).toBe("purchase item");
  expect(friendlyFieldMessage("Required")).toBe("is required");
  expect(friendlyFieldMessage("Pick a date")).toBe("Pick a date");
});

test("audit table names read as record types", () => {
  expect(tableLabel("StockUnit")).toBe("QR code");
  expect(tableLabel("Batches")).toBe("Batch");
  expect(tableLabel("Employees")).toBe("Employee");
  expect(tableLabel("FarmSettings")).toBe("Farm settings");
  expect(tableLabel("BatchVaccineSchedule")).toBe("Batch vaccine schedule");
});
