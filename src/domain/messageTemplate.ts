import { formatLongDate } from './dates';
import { DUE_LABELS } from './labels';
import { formatPlate } from './plate';
import { foldText } from './text';
import type { ReminderDetails } from './types';

export const DEFAULT_MESSAGE_TEMPLATE =
  'Merhaba {ad}, {plaka} plakalı aracınızın {işlem} zamanı geldi. Size uygun bir gün bekleriz.';

type MessageData = Pick<
  ReminderDetails,
  'customerName' | 'plate' | 'serviceType' | 'reminderDate'
>;

/** Fills {ad}, {plaka}, {işlem} and {tarih}. Unknown placeholders are left as typed. */
export function renderMessage(template: string, data: MessageData): string {
  const values: Record<string, string> = {
    ad: data.customerName,
    plaka: formatPlate(data.plate),
    islem: DUE_LABELS[data.serviceType],
    tarih: formatLongDate(data.reminderDate),
  };
  return template.replace(
    /\{([^{}]+)\}/g,
    (placeholder, key: string) => values[foldText(key.trim())] ?? placeholder,
  );
}

/** `phone` is in +90... form; wa.me wants digits only. */
export function buildWhatsAppUrl(phone: string, message?: string): string {
  const base = `https://wa.me/${phone.replace(/\D/g, '')}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
