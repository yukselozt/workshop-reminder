import { Linking } from 'react-native';

import { buildWhatsAppUrl } from '@/domain/messageTemplate';

import { showMessage } from './dialogs';

export async function callPhone(phone: string): Promise<void> {
  try {
    await Linking.openURL(`tel:${phone}`);
  } catch {
    showMessage('Arama başlatılamadı', 'Bu cihazdan telefon araması yapılamıyor.');
  }
}

/** Only opens the chat with the text filled in. The owner presses send. */
export async function openWhatsApp(phone: string, message?: string): Promise<void> {
  try {
    await Linking.openURL(buildWhatsAppUrl(phone, message));
  } catch {
    showMessage('WhatsApp açılamadı', 'WhatsApp yüklü mü, kontrol et.');
  }
}
