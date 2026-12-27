import { useLocalSearchParams } from 'expo-router';

import { QueryError } from '@/components/QueryError';
import { ServiceForm } from '@/components/ServiceForm';
import { findCustomerByPlate } from '@/data/customers';
import { getReminder } from '@/data/reminders';
import { getSettings } from '@/data/settings';
import { nextServiceType } from '@/domain/reminderRules';
import { useLiveQuery } from '@/hooks/useLiveQuery';

/** Opened empty, with a `reminderId` ("Geldi") or with the `plate` of a known vehicle. */
export default function NewServiceScreen() {
  const params = useLocalSearchParams<{ reminderId?: string; plate?: string }>();
  const { data, error } = useLiveQuery(
    async (db) => {
      const settings = await getSettings(db);
      const reminder = params.reminderId ? await getReminder(db, params.reminderId) : null;
      if (reminder) {
        const { customerName: name, phone, plate, reminderId, serviceType } = reminder;
        return {
          settings,
          customer: { name, phone, plate },
          answered: { reminderId, suggestedType: nextServiceType(serviceType) },
        };
      }
      const owner = params.plate ? await findCustomerByPlate(db, params.plate) : null;
      if (owner && params.plate) {
        return { settings, customer: { ...owner, plate: params.plate } };
      }
      return { settings };
    },
    [params.reminderId, params.plate],
  );

  if (!data) return error ? <QueryError error={error} /> : null;
  return <ServiceForm {...data} />;
}
