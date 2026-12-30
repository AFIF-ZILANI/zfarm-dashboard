/** The farm runs on Bangladesh time (UTC+6, no daylight saving) -- whatever zone the browser is in. */
const FARM_UTC_OFFSET_HOURS = 6;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Farm-local hour (0-6) the farm day starts at; from /auth/me, set by AuthProvider. Same rule as the
 * server's lib/farm-day.ts: with 4, 01:30 still belongs to the previous farm day. */
let dayStartHour = 0;
export const getDayStartHour = () => dayStartHour;
export function setDayStartHour(hour: number) {
  dayStartHour = hour;
}

/** The farm day an instant falls on, as a whole-day count since the epoch. */
export const farmDayNumber = (d: Date) =>
  Math.floor((d.getTime() + (FARM_UTC_OFFSET_HOURS - dayStartHour) * 3_600_000) / DAY_MS);

/** Today's farm date as "YYYY-MM-DD", the default for a date field. */
export const farmToday = (now: Date = new Date()) => new Date(farmDayNumber(now) * DAY_MS).toISOString().slice(0, 10);

/** The instant a farm day ("2026-12-24") begins, for from/to filters on timestamps. `plusDays: 1` is where it ends. */
export const farmDayStart = (day: string, plusDays = 0) =>
  new Date(Date.parse(day) + plusDays * DAY_MS - (FARM_UTC_OFFSET_HOURS - dayStartHour) * 3_600_000);

/** The instant to save for something done on a picked farm day: the time now for today (noon could still be
 *  ahead), noon in Bangladesh for any other day, so it stays on that day whatever zone the browser is in. */
export const farmInstant = (day: string, now: Date = new Date()) =>
  (day === farmToday(now) ? now : new Date(`${day}T12:00:00+06:00`)).toISOString();

/** A stored farm date ("2026-12-01T00:00:00Z" = that calendar day) as a farm day number. */
const storedFarmDay = (iso: string) => Math.round(Date.parse(iso.slice(0, 10)) / DAY_MS);

/** Farm days from today until a stored farm date: 0 = today, negative = that many days ago. */
export const farmDaysUntil = (dateIso: string, now: Date = new Date()) => storedFarmDay(dateIso) - farmDayNumber(now);

/** Whole farm days since an instant (a timestamp, not a stored date): 0 = earlier today. */
export const farmDaysSince = (instantIso: string, now: Date = new Date()) =>
  farmDayNumber(now) - farmDayNumber(new Date(instantIso));

/** "today", "in 1 day", "in 3 days", "1 day overdue", "4 days overdue". */
export function dueLabel(daysUntil: number): string {
  if (daysUntil === 0) return "today";
  const n = Math.abs(daysUntil);
  const unit = n === 1 ? "day" : "days";
  return daysUntil > 0 ? `in ${n} ${unit}` : `${n} ${unit} overdue`;
}
