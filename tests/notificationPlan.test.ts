import { describe, expect, it } from 'vitest';

import { addDays } from '@/domain/dates';
import {
  MAX_DAILY_NOTIFICATIONS,
  planDailyNotifications,
  type OpenReminder,
} from '@/domain/notificationPlan';

const NINE = { hour: 9, minute: 0 };
const TODAY = '2026-12-27';
const beforeNine = new Date(2026, 11, 27, 8, 0);
const afterNine = new Date(2026, 11, 27, 10, 0);

const due = (date: string, customerId = date): OpenReminder => ({ customerId, date });

describe('planDailyNotifications', () => {
  it('schedules nothing when nobody has to be called', () => {
    expect(planDailyNotifications([], NINE, beforeNine)).toEqual([]);
  });

  it('covers the next 14 mornings when someone is overdue', () => {
    const plan = planDailyNotifications([due('2026-12-20')], NINE, beforeNine);
    expect(plan.map((n) => n.date)).toEqual(
      Array.from({ length: 14 }, (_, day) => addDays(TODAY, day)),
    );
    expect(plan.every((n) => n.customerCount === 1)).toBe(true);
  });

  it('starts tomorrow when this morning has already passed', () => {
    const plan = planDailyNotifications([due('2026-12-20')], NINE, afterNine);
    expect(plan).toHaveLength(14);
    expect(plan[0].date).toBe('2026-12-28');
    expect(plan.every((n) => n.fireAt > afterNine)).toBe(true);
  });

  it('never plans for the current minute', () => {
    const exactlyNine = new Date(2026, 11, 27, 9, 0);
    expect(planDailyNotifications([due(TODAY)], NINE, exactlyNine)[0].date).toBe('2026-12-28');
  });

  it('fires at the chosen local time', () => {
    const [first] = planDailyNotifications([due(TODAY)], { hour: 8, minute: 30 }, beforeNine);
    expect(first.fireAt).toEqual(new Date(2026, 11, 27, 8, 30));
  });

  it('keeps reminding after the due day when nothing was done', () => {
    const plan = planDailyNotifications([due('2026-12-30')], NINE, beforeNine);
    expect(plan[0].date).toBe('2026-12-30');
    expect(plan.at(-1)?.date).toBe('2027-01-09');
    expect(plan).toHaveLength(11);
  });

  it('sends one notification per day and counts each customer once', () => {
    const plan = planDailyNotifications(
      [due(TODAY, 'a'), due(TODAY, 'a'), due(TODAY, 'b'), due('2026-12-28', 'c')],
      NINE,
      beforeNine,
    );
    expect(plan[0].customerCount).toBe(2);
    expect(plan[1].customerCount).toBe(3);
    expect(new Set(plan.map((n) => n.date)).size).toBe(plan.length);
  });

  it('never exceeds 60, and gives the rest of the budget to the nearest later days', () => {
    const reminders = [due('2026-12-01')];
    for (let day = 0; day < 400; day += 1) reminders.push(due(addDays(TODAY, day)));
    const plan = planDailyNotifications(reminders, NINE, beforeNine);
    expect(MAX_DAILY_NOTIFICATIONS).toBe(60);
    expect(plan).toHaveLength(60);
    expect(plan.at(-1)?.date).toBe(addDays(TODAY, 59));
  });

  it('skips later days on which no reminder falls due', () => {
    const plan = planDailyNotifications(
      [due('2026-12-20'), due('2027-04-01'), due('2027-11-01')],
      NINE,
      beforeNine,
    );
    expect(plan).toHaveLength(16);
    expect(plan.slice(14).map((n) => [n.date, n.customerCount])).toEqual([
      ['2027-04-01', 2],
      ['2027-11-01', 3],
    ]);
  });

  it('returns the days in order without gaps in a plain future plan', () => {
    const plan = planDailyNotifications(
      [due('2027-11-01'), due('2027-04-01', 'a'), due('2027-04-01', 'b')],
      NINE,
      beforeNine,
    );
    expect(plan.map((n) => [n.date, n.customerCount])).toEqual([
      ['2027-04-01', 2],
      ['2027-11-01', 3],
    ]);
  });
});
