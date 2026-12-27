import { addDays, toIsoDate, toLocalDate } from './dates';
import type { IsoDate, TimeOfDay } from './types';

/** iOS keeps at most 64 pending local notifications per app; the rest is headroom. */
export const MAX_DAILY_NOTIFICATIONS = 60;

/** Within this window every morning with someone to call gets a notification. */
export const DAILY_WINDOW_DAYS = 14;

export type OpenReminder = { customerId: string; date: IsoDate };

export type DailyNotification = {
  date: IsoDate;
  fireAt: Date;
  /** Customers to call that morning if nothing is handled before then. */
  customerCount: number;
};

/**
 * One notification per day, never per customer. The next 14 mornings are covered as long
 * as anyone is due or overdue; what is left goes to later days on which a reminder falls due.
 */
export function planDailyNotifications(
  reminders: readonly OpenReminder[],
  time: TimeOfDay,
  now: Date,
): DailyNotification[] {
  const today = toIsoDate(now);
  const firstDay = toLocalDate(today, time) > now ? today : addDays(today, 1);
  const lastWindowDay = addDays(firstDay, DAILY_WINDOW_DAYS - 1);

  const days: IsoDate[] = [];
  for (let offset = 0; offset < DAILY_WINDOW_DAYS; offset += 1) days.push(addDays(firstDay, offset));
  const laterDays = new Set(reminders.map(({ date }) => date).filter((date) => date > lastWindowDay));
  days.push(...[...laterDays].sort());

  const sorted = [...reminders].sort((a, b) => a.date.localeCompare(b.date));
  const dueCustomers = new Set<string>();
  const plan: DailyNotification[] = [];
  let next = 0;
  for (const date of days) {
    if (plan.length === MAX_DAILY_NOTIFICATIONS) break;
    while (next < sorted.length && sorted[next].date <= date) {
      dueCustomers.add(sorted[next].customerId);
      next += 1;
    }
    if (dueCustomers.size > 0) {
      plan.push({ date, fireAt: toLocalDate(date, time), customerCount: dueCustomers.size });
    }
  }
  return plan;
}
