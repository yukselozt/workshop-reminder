import { Tabs } from 'expo-router/js-tabs';

import { Icon } from '@/components/Icon';
import { colors } from '@/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerTitleStyle: { fontSize: 20, fontWeight: '700', color: colors.text },
        headerTitleAlign: 'left',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Aranacaklar',
          tabBarIcon: ({ color }) => <Icon name="phone.fill" color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="customers"
        options={{
          title: 'Müşteriler',
          tabBarIcon: ({ color }) => <Icon name="person.2.fill" color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ayarlar',
          tabBarIcon: ({ color }) => <Icon name="gearshape.fill" color={color} size={26} />,
        }}
      />
    </Tabs>
  );
}
