import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';

import { toIsoDate, toLocalDate } from '@/domain/dates';
import type { IsoDate } from '@/domain/types';
import { colors } from '@/theme';

import { Button } from './Button';

/** Month calendar with a confirm button, made for the inside of a BottomSheet. */
export function CalendarPicker({
  initial,
  minimum,
  confirmLabel,
  onConfirm,
}: {
  initial: IsoDate;
  minimum?: IsoDate;
  confirmLabel: string;
  onConfirm: (date: IsoDate) => void;
}) {
  const [date, setDate] = useState(initial);
  return (
    <>
      <DateTimePicker
        mode="date"
        display="inline"
        locale="tr-TR"
        themeVariant="light"
        accentColor={colors.primary}
        value={toLocalDate(date)}
        minimumDate={minimum ? toLocalDate(minimum) : undefined}
        onValueChange={(_event, next) => setDate(toIsoDate(next))}
      />
      <Button label={confirmLabel} onPress={() => onConfirm(date)} />
    </>
  );
}
