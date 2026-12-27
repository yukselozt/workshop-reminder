import type { AnnualDate, IsoDate, TimeOfDay } from './types';

const MONTH_NAMES = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const pad = (value: number) => String(value).padStart(2, '0');

function split(iso: IsoDate): [year: number, month: number, day: number] {
  const [year, month, day] = iso.split('-').map(Number);
  return [year, month, day];
}

function build(year: number, month: number, day: number): IsoDate {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** True only for real calendar days, so 2026-02-30 is rejected. */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = split(value);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export function toIsoDate(date: Date): IsoDate {
  return build(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Local time on the given day; midnight unless a time is passed. */
export function toLocalDate(iso: IsoDate, time: TimeOfDay = { hour: 0, minute: 0 }): Date {
  const [year, month, day] = split(iso);
  return new Date(year, month - 1, day, time.hour, time.minute, 0, 0);
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const [year, month, day] = split(iso);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return build(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Clamps to the last day of the target month: Jan 31 + 1 month is Feb 28 or 29. */
export function addMonths(iso: IsoDate, months: number): IsoDate {
  const [year, month, day] = split(iso);
  const monthIndex = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(monthIndex / 12);
  const targetMonth = (monthIndex % 12) + 1;
  return build(targetYear, targetMonth, Math.min(day, daysInMonth(targetYear, targetMonth)));
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  const utc = (iso: IsoDate) => {
    const [year, month, day] = split(iso);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** First occurrence of an annual date strictly after the given day. */
export function nextAnnualDate(after: IsoDate, { month, day }: AnnualDate): IsoDate {
  const [year] = split(after);
  const inYear = (y: number) => build(y, month, Math.min(day, daysInMonth(y, month)));
  const thisYear = inYear(year);
  return thisYear > after ? thisYear : inYear(year + 1);
}

/** 27.12.2026 */
export function formatShortDate(iso: IsoDate): string {
  const [year, month, day] = split(iso);
  return `${pad(day)}.${pad(month)}.${year}`;
}

/** 27 Aralık 2026 */
export function formatLongDate(iso: IsoDate): string {
  const [year, month, day] = split(iso);
  return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
}

/** 1 Nisan */
export function formatAnnualDate({ month, day }: AnnualDate): string {
  return `${day} ${MONTH_NAMES[month - 1]}`;
}

/** 09.00 */
export function formatTime({ hour, minute }: TimeOfDay): string {
  return `${pad(hour)}.${pad(minute)}`;
}
