import { useState } from 'react';

import { addDays, formatLongDate } from '@/domain/dates';
import { postponeDate } from '@/domain/reminderRules';
import type { IsoDate, ReminderDetails } from '@/domain/types';

import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { CalendarPicker } from './CalendarPicker';

/**
 * One sheet for both steps. With a system menu for the first step, iOS could drop the
 * calendar because the menu was still closing when the calendar opened.
 */
export function PostponeSheet({
  reminder,
  today,
  onPostpone,
  onCancel,
}: {
  reminder: ReminderDetails;
  today: IsoDate;
  onPostpone: (date: IsoDate) => void;
  onCancel: () => void;
}) {
  const [pickingDate, setPickingDate] = useState(false);
  const inOneWeek = postponeDate(reminder.reminderDate, 'week', today);
  const inOneMonth = postponeDate(reminder.reminderDate, 'month', today);

  return (
    <BottomSheet title={`${reminder.customerName} ne zaman hatırlatılsın?`} onCancel={onCancel}>
      {pickingDate ? (
        <CalendarPicker
          initial={inOneWeek}
          minimum={addDays(today, 1)}
          confirmLabel="Ertele"
          onConfirm={onPostpone}
        />
      ) : (
        <>
          <Button
            label={`1 hafta: ${formatLongDate(inOneWeek)}`}
            onPress={() => onPostpone(inOneWeek)}
          />
          <Button
            label={`1 ay: ${formatLongDate(inOneMonth)}`}
            onPress={() => onPostpone(inOneMonth)}
          />
          <Button label="Tarih seç" onPress={() => setPickingDate(true)} />
        </>
      )}
    </BottomSheet>
  );
}
