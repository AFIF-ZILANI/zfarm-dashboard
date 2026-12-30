import { expect, test } from "bun:test";
import { dueLabel, farmDayStart, farmInstant, farmDaysSince, farmDaysUntil, farmToday, setDayStartHour } from "./farm-day";

test("farm day turns at the day-start hour on Dhaka time", () => {
  setDayStartHour(4);
  // 02:00 Dhaka on Dec 2 = 20:00 UTC Dec 1: still Dec 1 on the farm (day starts at 04:00).
  expect(farmToday(new Date("2026-12-01T20:00:00Z"))).toBe("2026-12-01");
  // 05:00 Dhaka on Dec 2 = 23:00 UTC Dec 1: the new farm day.
  expect(farmToday(new Date("2026-12-01T23:00:00Z"))).toBe("2026-12-02");
  setDayStartHour(0);
});

test("days until a stored date and since an instant", () => {
  const now = new Date("2026-12-01T06:00:00Z"); // noon in Dhaka
  expect(farmDaysUntil("2026-12-01T00:00:00Z", now)).toBe(0);
  expect(farmDaysUntil("2026-12-04T00:00:00Z", now)).toBe(3);
  expect(farmDaysUntil("2026-11-30T00:00:00Z", now)).toBe(-1);
  expect(farmDaysSince("2026-11-29T10:00:00Z", now)).toBe(2);
});

test("due labels", () => {
  expect(dueLabel(0)).toBe("today");
  expect(dueLabel(1)).toBe("in 1 day");
  expect(dueLabel(-1)).toBe("1 day overdue");
  expect(dueLabel(-4)).toBe("4 days overdue");
});

test("a picked day is saved on that farm day, and filters cover all of it", () => {
  setDayStartHour(4);
  const now = new Date("2026-12-01T20:00:00Z"); // 02:00 Dhaka on Dec 2: still Dec 1 on the farm
  expect(farmInstant("2026-12-01", now)).toBe(now.toISOString());
  expect(farmInstant("2026-11-30", now)).toBe("2026-11-30T06:00:00.000Z");
  expect(farmToday(new Date(farmInstant("2026-11-30", now)))).toBe("2026-11-30");
  expect(farmDayStart("2026-12-01").toISOString()).toBe("2026-11-30T22:00:00.000Z");
  expect(farmDayStart("2026-12-01", 1).toISOString()).toBe("2026-12-01T22:00:00.000Z");
  setDayStartHour(0);
});
