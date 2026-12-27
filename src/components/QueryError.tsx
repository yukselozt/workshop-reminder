import { StyleSheet, View } from 'react-native';

import { notifyDataChanged } from '@/data/changes';
import { describeError } from '@/services/dialogs';
import { spacing } from '@/theme';

import { Banner } from './Banner';

export function QueryError({ error }: { error: unknown }) {
  return (
    <View style={styles.container}>
      <Banner
        tone="danger"
        text={`Kayıtlar okunamadı: ${describeError(error)}`}
        action={{ label: 'Tekrar dene', onPress: notifyDataChanged }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ container: { padding: spacing.lg } });
