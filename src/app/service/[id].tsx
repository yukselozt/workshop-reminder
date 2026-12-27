import { useLocalSearchParams } from 'expo-router';

import { QueryError } from '@/components/QueryError';
import { ServiceForm } from '@/components/ServiceForm';
import { getService } from '@/data/services';
import { getSettings } from '@/data/settings';
import { useLiveQuery } from '@/hooks/useLiveQuery';

export default function EditServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLiveQuery(
    async (db) => ({ settings: await getSettings(db), service: await getService(db, id) }),
    [id],
  );

  if (error) return <QueryError error={error} />;
  // The record is gone for a moment while the screen closes after deleting it.
  if (!data?.service) return null;
  return <ServiceForm settings={data.settings} existing={data.service} />;
}
