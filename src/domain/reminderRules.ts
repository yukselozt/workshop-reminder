import { addDays, addMonths, nextAnnualDate } from './dates';
import type { IsoDate, ServiceType, Settings } from './types';

export const OIL_MONTH_OPTIONS = [3, 6, 12] as const;

type RuleSettings = Pick<Settings, 'oilMonths' | 'summerSwitchDate' | 'winterSwitchDate'>;

/**
 * Tires follow the season instead of a flat six months: winter tires fitted in late
 * December must be recalled in April, not at the end of June.
 */
export function suggestReminderDate(
  type: ServiceType,
  serviceDate: IsoDate,
  settings: RuleSettings,
): IsoDate {
  switch (type) {
    case 'oil':
      return addMonths(serviceDate, settings.oilMonths);
    case 'winter_tires':
      return nextAnnualDate(serviceDate, settings.summerSwitchDate);
    case 'summer_tires':
      return nextAnnualDate(serviceDate, settings.winterSwitchDate);
  }
}

/** Service types that replace each other. A new tire change makes older tire reminders obsolete. */
export function relatedServiceTypes(type: ServiceType): ServiceType[] {
  return type === 'oil' ? ['oil'] : ['winter_tires', 'summer_tires'];
}

/** The service that is expected on the visit a reminder asks for. */
export function nextServiceType(type: ServiceType): ServiceType {
  switch (type) {
    case 'oil':
      return 'oil';
    case 'winter_tires':
      return 'summer_tires';
    case 'summer_tires':
      return 'winter_tires';
  }
}

export type PostponeStep = 'week' | 'month';

/** Counts from today for overdue reminders, so postponing always lands in the future. */
export function postponeDate(current: IsoDate, step: PostponeStep, today: IsoDate): IsoDate {
  const base = current > today ? current : today;
  return step === 'week' ? addDays(base, 7) : addMonths(base, 1);
}
