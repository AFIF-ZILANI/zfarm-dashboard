import { expect, test } from "bun:test";
import { formatDate, formatDateTime } from "./utils";

// Same answer whatever zone the browser is in (try: TZ=America/New_York bun test).
test("dates read on farm time, one format", () => {
  expect(formatDate("2026-11-27T00:00:00Z")).toBe("27 Nov 2026"); // a stored farm date
  expect(formatDate("2026-11-26T19:30:00Z")).toBe("27 Nov 2026"); // 01:30 on the 27th in Dhaka
  expect(formatDateTime("2026-11-27T08:05:00Z")).toBe("27 Nov 2026, 14:05");
});
