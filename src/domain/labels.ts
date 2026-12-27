import type { ReminderStatus, ServiceType } from './types';

/** What was done. */
export const SERVICE_LABELS: Record<ServiceType, string> = {
  oil: 'Yağ bakımı',
  winter_tires: 'Kışlık takıldı',
  summer_tires: 'Yazlık takıldı',
};

export const SERVICE_SHORT_LABELS: Record<ServiceType, string> = {
  oil: 'Yağ',
  winter_tires: 'Kışlık takıldı',
  summer_tires: 'Yazlık takıldı',
};

/** What the customer is called back for. */
export const DUE_LABELS: Record<ServiceType, string> = {
  oil: 'yağ bakımı',
  winter_tires: 'yazlık lastik değişimi',
  summer_tires: 'kışlık lastik değişimi',
};

export const STATUS_LABELS: Record<ReminderStatus, string> = {
  pending: 'Bekliyor',
  called: 'Arandı',
  postponed: 'Ertelendi',
  came: 'Geldi',
  not_interested: 'İlgilenmiyor',
};
