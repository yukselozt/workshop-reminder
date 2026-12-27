/** Calendar day in local time, formatted as YYYY-MM-DD. */
export type IsoDate = string;

export type ServiceType = 'oil' | 'winter_tires' | 'summer_tires';

export const SERVICE_TYPES: readonly ServiceType[] = ['oil', 'winter_tires', 'summer_tires'];

export type ReminderStatus = 'pending' | 'called' | 'postponed' | 'came' | 'not_interested';

export const REMINDER_STATUSES: readonly ReminderStatus[] = [
  'pending',
  'called',
  'postponed',
  'came',
  'not_interested',
];

export type TimeOfDay = { hour: number; minute: number };

/** A day that repeats every year. `month` is 1-12. */
export type AnnualDate = { month: number; day: number };

export type Settings = {
  notificationTime: TimeOfDay;
  oilMonths: number;
  /** Customers with winter tires are called back on this day. */
  summerSwitchDate: AnnualDate;
  /** Customers with summer tires are called back on this day. */
  winterSwitchDate: AnnualDate;
  messageTemplate: string;
  /** ISO timestamp, or null when no backup was ever taken. */
  lastBackupAt: string | null;
};

/** Everything a call-list card needs about one reminder. */
export type ReminderDetails = {
  reminderId: string;
  reminderDate: IsoDate;
  status: ReminderStatus;
  /** ISO timestamp of the last status or date change. */
  changedAt: string;
  serviceId: string;
  serviceType: ServiceType;
  serviceDate: IsoDate;
  vehicleId: string;
  plate: string;
  customerId: string;
  customerName: string;
  phone: string;
};
