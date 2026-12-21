import ListOrdered from 'lucide-react-native/dist/esm/icons/list-ordered';
import { usePathname, useRouter } from 'expo-router';
// Deep subpath imports avoid pulling in the full lucide-react-native icon
// barrel (~3200 named exports) into the web bundle — see issue #32.
import Calendar from 'lucide-react-native/dist/esm/icons/calendar';
import Network from 'lucide-react-native/dist/esm/icons/network';
import Users from 'lucide-react-native/dist/esm/icons/users';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { shadowPresets } from '../../theme/shadows';
import { colors } from '../../theme/tokens';

export type TournamentTab = 'schedule' | 'draw' | 'teams' | 'officials';

interface TournamentBottomMenuProps {
  activeTab?: TournamentTab;
  onTabChange?: (tab: TournamentTab) => void;
}

interface MenuItemConfig {
  key: TournamentTab;
  label: string;
  IconComponent: React.ComponentType<any>;
  route?: string;
}

export const TournamentBottomMenu: React.FC<TournamentBottomMenuProps> = ({
  activeTab,
  onTabChange
}) => {
  const router = useRouter();
  const pathname = usePathname();

  const menuItems: MenuItemConfig[] = [
    {
      key: 'schedule',
      label: 'Schedule',
      IconComponent: Calendar,
      route: '/tournament-detail'
    },
    {
      key: 'draw',
      label: 'Pools & Draw',
      IconComponent: Network,
    },
    { key: 'teams', label: 'Teams', IconComponent: ListOrdered },
    {
      key: 'officials',
      label: 'Officials',
      IconComponent: Users,
      route: '/tournament-ref'
    }
  ];

  const isActive = (item: MenuItemConfig) => {
    if (activeTab) {
      return activeTab === item.key;
    }

    // Fallback to pathname checking if activeTab not provided
    if (item.key === 'schedule' && pathname === '/tournament-detail') {
      return true;
    }
    if (item.key === 'officials' && pathname === '/tournament-ref') {
      return true;
    }
    return false;
  };

  const handlePress = (item: MenuItemConfig) => {
    if (onTabChange) {
      // If we have a tab change handler, use it instead of navigation
      onTabChange(item.key);
    } else if (item.route) {
      // Otherwise, navigate normally
      router.push(item.route as any);
    }
  };

  return (
    <View style={styles.container}>
      {menuItems.map((item) => {
        const active = isActive(item);
        const { IconComponent } = item;
        return (
          <TouchableOpacity
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.menuItem, active && styles.activeMenuItem]}
            onPress={() => handlePress(item)}
            activeOpacity={0.7}
          >
            <IconComponent
              size={20}
              color={active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
            />
            <Text style={{ color: active ? '#fff' : '#cbd5e1', fontSize: 12 }}>{item.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
    paddingBottom: 12,
    paddingTop: 8,
    paddingHorizontal: 6,
    ...shadowPresets.large,
    elevation: 8,
  },
  menuItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 8,
  },
  activeMenuItem: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
});

export default TournamentBottomMenu;