import { addDays, daysBetween } from './dates';
import type { IsoDate, ReminderDetails, ReminderStatus } from './types';

export const UPCOMING_DAYS = 7;

/** Still has to be called. */
export const OPEN_STATUSES: readonly ReminderStatus[] = ['pending', 'postponed'];

export type CallList = {
  overdue: ReminderDetails[];
  today: ReminderDetails[];
  upcoming: ReminderDetails[];
  /** Called but has not come yet. Stays visible until the owner closes it. */
  awaiting: ReminderDetails[];
};

export function buildCallList(reminders: readonly ReminderDetails[], today: IsoDate): CallList {
  const list: CallList = { overdue: [], today: [], upcoming: [], awaiting: [] };
  const lastUpcomingDay = addDays(today, UPCOMING_DAYS);

  for (const reminder of reminders) {
    if (reminder.status === 'called') list.awaiting.push(reminder);
    else if (!OPEN_STATUSES.includes(reminder.status)) continue;
    else if (reminder.reminderDate < today) list.overdue.push(reminder);
    else if (reminder.reminderDate === today) list.today.push(reminder);
    else if (reminder.reminderDate <= lastUpcomingDay) list.upcoming.push(reminder);
  }

  const byDate = (a: ReminderDetails, b: ReminderDetails) =>
    a.reminderDate.localeCompare(b.reminderDate) || a.customerName.localeCompare(b.customerName);
  list.overdue.sort(byDate);
  list.today.sort(byDate);
  list.upcoming.sort(byDate);
  list.awaiting.sort((a, b) => a.changedAt.localeCompare(b.changedAt));
  return list;
}

export function describeDueDate(reminderDate: IsoDate, today: IsoDate): string {
  const days = daysBetween(reminderDate, today);
  if (days > 0) return `${days} gün gecikti`;
  if (days === 0) return 'Bugün';
  return days === -1 ? 'Yarın' : `${-days} gün sonra`;
}
