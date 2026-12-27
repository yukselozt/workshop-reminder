import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomBar } from '@/components/BottomBar';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { QueryError } from '@/components/QueryError';
import { searchCustomers } from '@/data/customers';
import { formatShortDate } from '@/domain/dates';
import { SERVICE_LABELS } from '@/domain/labels';
import { formatPhone } from '@/domain/phone';
import { formatPlate } from '@/domain/plate';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

export default function CustomersScreen() {
  const [query, setQuery] = useState('');
  const { data: customers, error } = useLiveQuery((db) => searchCustomers(db, query), [query]);

  if (!customers) return error ? <QueryError error={error} /> : null;

  return (
    <View style={styles.screen}>
      <View style={styles.searchBar}>
        <TextInput
          accessibilityLabel="Müşteri ara"
          value={query}
          onChangeText={setQuery}
          placeholder="Ad, plaka veya telefon"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="always"
          returnKeyType="search"
          style={styles.search}
        />
      </View>
      <FlatList
        data={customers}
        keyExtractor={(customer) => customer.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/customer/${item.id}`)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.rowText}>
              <Text style={styles.name}>{item.name}</Text>
              {item.vehicles.length > 0 && (
                <Text style={styles.plates}>
                  {item.vehicles.map(({ plate }) => formatPlate(plate)).join(', ')}
                </Text>
              )}
              <Text style={styles.detail}>{formatPhone(item.phone)}</Text>
              {item.lastService && (
                <Text style={styles.detail}>
                  Son işlem: {SERVICE_LABELS[item.lastService.type]} ·{' '}
                  {formatShortDate(item.lastService.date)}
                </Text>
              )}
            </View>
            <Icon name="chevron.right" color={colors.textMuted} size={16} />
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          query.trim() === '' ? (
            <EmptyState title="Henüz müşteri yok" text="İlk kaydı girince müşteri burada görünür." />
          ) : (
            <EmptyState title="Bulunamadı" text="Adı, plakayı veya telefonu kontrol et." />
          )
        }
      />
      <BottomBar>
        <Button label="Yeni kayıt" icon="plus" onPress={() => router.push('/service/new')} />
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchBar: { padding: spacing.lg, paddingBottom: spacing.sm },
  search: {
    minHeight: touchTarget.large,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
    color: colors.text,
  },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.6 },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  plates: { fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  detail: { fontSize: fontSize.small, lineHeight: 21, color: colors.textMuted },
  separator: { height: spacing.sm },
});
