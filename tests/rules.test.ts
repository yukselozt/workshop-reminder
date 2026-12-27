import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS } from '@/data/settings';
import { buildCallList, describeDueDate } from '@/domain/callList';
import {
  addDays,
  addMonths,
  daysBetween,
  formatLongDate,
  isIsoDate,
  nextAnnualDate,
  toIsoDate,
  toLocalDate,
} from '@/domain/dates';
import {
  buildWhatsAppUrl,
  DEFAULT_MESSAGE_TEMPLATE,
  renderMessage,
} from '@/domain/messageTemplate';
import { formatPhone, normalizePhone } from '@/domain/phone';
import { formatPlate, isValidPlate, normalizePlate } from '@/domain/plate';
import { postponeDate, suggestReminderDate } from '@/domain/reminderRules';
import type { ReminderDetails } from '@/domain/types';

describe('dates', () => {
  it('uses the local calendar day, also just after midnight', () => {
    expect(toIsoDate(new Date(2026, 11, 27, 0, 5))).toBe('2026-12-27');
    expect(toIsoDate(new Date(2026, 11, 27, 23, 55))).toBe('2026-12-27');
    expect(toLocalDate('2026-12-27', { hour: 9, minute: 30 })).toEqual(
      new Date(2026, 11, 27, 9, 30),
    );
  });

  it('adds days and months across year ends and short months', () => {
    expect(addDays('2026-12-27', 7)).toBe('2027-01-03');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addMonths('2026-12-27', 12)).toBe('2027-12-27');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonths('2026-10-15', 3)).toBe('2027-01-15');
  });

  it('counts days between dates', () => {
    expect(daysBetween('2026-12-27', '2027-01-03')).toBe(7);
    expect(daysBetween('2027-01-03', '2026-12-27')).toBe(-7);
  });

  it('finds the next occurrence of an annual date', () => {
    expect(nextAnnualDate('2026-12-27', { month: 4, day: 1 })).toBe('2027-04-01');
    expect(nextAnnualDate('2027-03-31', { month: 4, day: 1 })).toBe('2027-04-01');
    expect(nextAnnualDate('2027-04-01', { month: 4, day: 1 })).toBe('2028-04-01');
    expect(nextAnnualDate('2026-12-27', { month: 2, day: 29 })).toBe('2027-02-28');
  });

  it('rejects impossible dates', () => {
    expect(isIsoDate('2026-12-27')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('27.12.2026')).toBe(false);
  });

  it('formats dates in Turkish', () => {
    expect(formatLongDate('2026-08-05')).toBe('5 Ağustos 2026');
  });
});

describe('reminder rules', () => {
  const suggest = (type: Parameters<typeof suggestReminderDate>[0], date: string) =>
    suggestReminderDate(type, date, DEFAULT_SETTINGS);

  it('recalls oil changes after 12 months by default', () => {
    expect(suggest('oil', '2026-12-27')).toBe('2027-12-27');
  });

  it('supports 3 and 6 months for customers who drive a lot', () => {
    const settings = { ...DEFAULT_SETTINGS, oilMonths: 3 };
    expect(suggestReminderDate('oil', '2026-12-27', settings)).toBe('2027-03-27');
    expect(suggestReminderDate('oil', '2026-12-27', { ...settings, oilMonths: 6 })).toBe(
      '2027-06-27',
    );
  });

  it('recalls winter tires on the next 1 April, not after six months', () => {
    expect(suggest('winter_tires', '2026-12-27')).toBe('2027-04-01');
    expect(suggest('winter_tires', '2026-10-20')).toBe('2027-04-01');
    expect(suggest('winter_tires', '2027-01-15')).toBe('2027-04-01');
  });

  it('recalls summer tires on the next 1 November', () => {
    expect(suggest('summer_tires', '2027-04-10')).toBe('2027-11-01');
    expect(suggest('summer_tires', '2026-12-27')).toBe('2027-11-01');
  });

  it('follows changed season dates', () => {
    const settings = { ...DEFAULT_SETTINGS, summerSwitchDate: { month: 3, day: 15 } };
    expect(suggestReminderDate('winter_tires', '2026-12-27', settings)).toBe('2027-03-15');
  });

  it('postpones overdue reminders from today and future ones from their own date', () => {
    expect(postponeDate('2026-11-01', 'week', '2026-12-27')).toBe('2027-01-03');
    expect(postponeDate('2026-11-01', 'month', '2026-12-27')).toBe('2027-01-27');
    expect(postponeDate('2026-12-30', 'week', '2026-12-27')).toBe('2027-01-06');
  });
});

describe('phone numbers', () => {
  it.each([
    ['05321234567'],
    ['5321234567'],
    ['0532 123 45 67'],
    ['(0532) 123-45-67'],
    ['+90 532 123 45 67'],
    ['+90 0532 123 45 67'],
    ['905321234567'],
    ['00905321234567'],
  ])('normalizes %s', (input) => {
    expect(normalizePhone(input)).toBe('+905321234567');
  });

  it('accepts landlines and foreign numbers', () => {
    expect(normalizePhone('0212 555 44 33')).toBe('+902125554433');
    expect(normalizePhone('+49 1512 3456789')).toBe('+4915123456789');
  });

  it('returns null while the number is incomplete', () => {
    for (const input of ['', '0532', '053212345', '532123456', '053212345678', '0132 123 45 67']) {
      expect(normalizePhone(input)).toBeNull();
    }
  });

  it('formats Turkish numbers for reading', () => {
    expect(formatPhone('+905321234567')).toBe('0532 123 45 67');
    expect(formatPhone('+4915123456789')).toBe('+4915123456789');
  });
});

describe('plates', () => {
  it('stores plates without spaces in upper case, also with Turkish i letters', () => {
    expect(normalizePlate(' 34 abc 123 ')).toBe('34ABC123');
    expect(normalizePlate('34 fi 1234')).toBe('34FI1234');
    expect(normalizePlate('34 Fİ 1234')).toBe('34FI1234');
    expect(normalizePlate('34 fı 1234')).toBe('34FI1234');
  });

  it('formats Turkish plates and leaves others unchanged', () => {
    expect(formatPlate('34ABC123')).toBe('34 ABC 123');
    expect(formatPlate('06A1234')).toBe('06 A 1234');
    expect(formatPlate('BAB1234X')).toBe('BAB1234X');
  });

  it('rejects text that cannot be a plate', () => {
    expect(isValidPlate('34ABC123')).toBe(true);
    expect(isValidPlate('34')).toBe(false);
    expect(isValidPlate('ABCDEF')).toBe(false);
  });
});

const reminder = (overrides: Partial<ReminderDetails>): ReminderDetails => ({
  reminderId: 'r',
  reminderDate: '2026-12-27',
  status: 'pending',
  changedAt: '2026-01-01T00:00:00.000Z',
  serviceId: 's',
  serviceType: 'oil',
  serviceDate: '2025-12-27',
  vehicleId: 'v',
  plate: '34ABC123',
  customerId: 'c',
  customerName: 'Ahmet',
  phone: '+905321234567',
  ...overrides,
});

describe('WhatsApp message', () => {
  it('fills in the customer, the plate and what is due', () => {
    expect(renderMessage(DEFAULT_MESSAGE_TEMPLATE, reminder({ serviceType: 'winter_tires' }))).toBe(
      'Merhaba Ahmet, 34 ABC 123 plakalı aracınızın yazlık lastik değişimi zamanı geldi. ' +
        'Size uygun bir gün bekleriz.',
    );
  });

  it('accepts placeholders typed without Turkish letters and keeps unknown ones', () => {
    expect(renderMessage('{AD} {islem} {tarih} {fiyat}', reminder({}))).toBe(
      'Ahmet yağ bakımı 27 Aralık 2026 {fiyat}',
    );
  });

  it('builds a wa.me link with an encoded message', () => {
    expect(buildWhatsAppUrl('+905321234567', 'Yağ & lastik?')).toBe(
      'https://wa.me/905321234567?text=Ya%C4%9F%20%26%20lastik%3F',
    );
  });
});

describe('call list', () => {
  const today = '2026-12-27';

  it('splits reminders into overdue, today and the next seven days', () => {
    const list = buildCallList(
      [
        reminder({ reminderId: 'soon', reminderDate: '2027-01-03' }),
        reminder({ reminderId: 'later', reminderDate: '2027-01-04' }),
        reminder({ reminderId: 'today', reminderDate: '2026-12-27' }),
        reminder({ reminderId: 'late', reminderDate: '2026-12-26' }),
        reminder({ reminderId: 'very-late', reminderDate: '2024-01-01', status: 'postponed' }),
      ],
      today,
    );
    expect(list.overdue.map((r) => r.reminderId)).toEqual(['very-late', 'late']);
    expect(list.today.map((r) => r.reminderId)).toEqual(['today']);
    expect(list.upcoming.map((r) => r.reminderId)).toEqual(['soon']);
  });

  it('keeps called customers visible and drops only closed ones', () => {
    const list = buildCallList(
      [
        reminder({ reminderId: 'called', status: 'called', reminderDate: '2026-01-01' }),
        reminder({ reminderId: 'came', status: 'came' }),
        reminder({ reminderId: 'no', status: 'not_interested' }),
      ],
      today,
    );
    expect(list.awaiting.map((r) => r.reminderId)).toEqual(['called']);
    expect([...list.overdue, ...list.today, ...list.upcoming]).toEqual([]);
  });

  it('describes how late a reminder is', () => {
    expect(describeDueDate('2026-12-24', today)).toBe('3 gün gecikti');
    expect(describeDueDate('2026-12-27', today)).toBe('Bugün');
    expect(describeDueDate('2026-12-28', today)).toBe('Yarın');
    expect(describeDueDate('2027-01-01', today)).toBe('5 gün sonra');
  });
});
