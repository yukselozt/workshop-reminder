import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

import { createBackup, parseBackup, restoreBackup, type RestoreSummary } from '@/data/backup';
import { getDatabase } from '@/data/connection';
import { saveSetting } from '@/data/settings';
import { toIsoDate } from '@/domain/dates';

/**
 * Opens the share sheet with a backup file. Returns false when the owner closed the sheet:
 * then nothing was saved anywhere and the last backup date must not move. That is why this
 * uses React Native's Share, `expo-sharing` does not report a cancelled sheet.
 */
export async function shareBackup(): Promise<boolean> {
  const db = await getDatabase();
  const backup = await createBackup(db);
  const file = new File(Paths.cache, `tamirci-yedek-${toIsoDate(new Date())}.json`);
  file.create({ overwrite: true });
  await file.write(JSON.stringify(backup));

  const result = await Share.share({ url: file.uri });
  if (result.action === Share.dismissedAction) return false;
  await saveSetting(db, 'lastBackupAt', backup.exportedAt);
  return true;
}

/** Returns null when no file was chosen. */
export async function pickAndRestoreBackup(): Promise<RestoreSummary | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
  if (picked.canceled) return null;

  // The picker hands over a temporary copy. It holds customer data, so it is removed again.
  const file = new File(picked.assets[0].uri);
  try {
    const backup = parseBackup(await file.text());
    return await restoreBackup(await getDatabase(), backup);
  } finally {
    if (file.exists) file.delete();
  }
}
