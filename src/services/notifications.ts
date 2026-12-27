import * as Notifications from 'expo-notifications';

import type { DailyNotification } from '@/domain/notificationPlan';

import type { PermissionState } from './permissions';

// Show the notification and play its sound even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function toPermissionState(
  permission: Notifications.NotificationPermissionsStatus,
): PermissionState {
  // On iOS, Expo docs say to rely on `ios.status` instead of the root `status`.
  switch (permission.ios?.status) {
    case Notifications.IosAuthorizationStatus.AUTHORIZED:
    case Notifications.IosAuthorizationStatus.PROVISIONAL:
    case Notifications.IosAuthorizationStatus.EPHEMERAL:
      return 'granted';
    case Notifications.IosAuthorizationStatus.DENIED:
      return 'denied';
    case Notifications.IosAuthorizationStatus.NOT_DETERMINED:
      return 'undetermined';
    default:
      if (permission.granted) return 'granted';
      return permission.canAskAgain ? 'undetermined' : 'denied';
  }
}

export async function getNotificationPermission(): Promise<PermissionState> {
  return toPermissionState(await Notifications.getPermissionsAsync());
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  const permission = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return toPermissionState(permission);
}

const DAILY_KIND = 'daily';
const TEST_IDENTIFIER = 'test';

/** Changes whenever the notification has to be scheduled again. */
const planKey = ({ fireAt, customerCount }: DailyNotification) =>
  `${fireAt.toISOString()}|${customerCount}`;

/** Makes the pending daily notifications match the plan. The test notification is not touched. */
export async function applyDailyNotifications(plan: readonly DailyNotification[]): Promise<void> {
  const planned = new Set(plan.map(({ date }) => date));
  const currentKeys = new Map<unknown, unknown>();

  // Outdated days go first, so the total never passes the iOS limit in between.
  for (const { identifier, content } of await Notifications.getAllScheduledNotificationsAsync()) {
    if (content.data?.kind !== DAILY_KIND) continue;
    if (planned.has(String(content.data.date))) currentKeys.set(content.data.date, content.data.key);
    else await Notifications.cancelScheduledNotificationAsync(identifier);
  }

  for (const notification of plan) {
    const { date, fireAt, customerCount } = notification;
    const key = planKey(notification);
    if (currentKeys.get(date) === key) continue;
    // Reusing the identifier replaces the pending notification of that day.
    await Notifications.scheduleNotificationAsync({
      identifier: `${DAILY_KIND}-${date}`,
      content: {
        title: `Bugün aranacak ${customerCount} müşteri var`,
        body: 'Listeyi açmak için dokun.',
        sound: true,
        data: { kind: DAILY_KIND, date, key },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
    });
  }
}

export async function scheduleTestNotification(delaySeconds: number): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: TEST_IDENTIFIER,
    content: {
      title: 'Deneme bildirimi',
      body: 'Bildirimler çalışıyor.',
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + delaySeconds * 1000),
    },
  });
}

export async function cancelAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export function onNotificationOpened(listener: () => void): () => void {
  const subscription = Notifications.addNotificationResponseReceivedListener(listener);
  return () => subscription.remove();
}
