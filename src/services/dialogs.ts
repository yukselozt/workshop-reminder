import { ActionSheetIOS, Alert } from 'react-native';

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function showMessage(title: string, message?: string): void {
  Alert.alert(title, message, [{ text: 'Tamam' }]);
}

export function showError(title: string, error: unknown): void {
  showMessage(title, describeError(error));
}

export function confirm(options: {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  const { title, message, confirmLabel, cancelLabel = 'Vazgeç', destructive = false } = options;
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      {
        text: confirmLabel,
        style: destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ]);
  });
}

/** Returns the chosen value, or null when the sheet was cancelled. */
export function choose<T extends string>(
  options: readonly { value: T; label: string }[],
  { title, message }: { title?: string; message?: string } = {},
): Promise<T | null> {
  return new Promise((resolve) => {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: [...options.map(({ label }) => label), 'Vazgeç'],
        cancelButtonIndex: options.length,
      },
      (index) => resolve(options[index]?.value ?? null),
    );
  });
}
